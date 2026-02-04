import os
import uuid
import shutil
from pathlib import Path
from typing import Optional

import librosa
import numpy as np
import soundfile as sf
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydub import AudioSegment
from pydub.generators import Sine

app = FastAPI(title="Guitar Practice App")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directories
UPLOAD_DIR = Path("uploads")
PROCESSED_DIR = Path("processed")
UPLOAD_DIR.mkdir(exist_ok=True)
PROCESSED_DIR.mkdir(exist_ok=True)

# Mount static files for serving processed audio
app.mount("/processed", StaticFiles(directory="processed"), name="processed")


def detect_bpm(audio_path: str) -> float:
    """Detect BPM of an audio file using librosa."""
    y, sr = librosa.load(audio_path, sr=None, mono=True)
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    # Handle both scalar and array returns from different librosa versions
    if hasattr(tempo, '__len__'):
        return float(tempo[0])
    return float(tempo)


def generate_metronome(bpm: float, duration: float, output_path: str, sr: int = 44100):
    """Generate a metronome click track at the specified BPM."""
    # Calculate samples per beat
    samples_per_beat = int((60.0 / bpm) * sr)
    total_samples = int(duration * sr)

    # Create click sound (short sine wave burst)
    click_duration = 0.02  # 20ms click
    click_samples = int(click_duration * sr)
    t = np.linspace(0, click_duration, click_samples, False)

    # High click for downbeat (first beat), lower for others
    high_click = np.sin(2 * np.pi * 1000 * t) * np.exp(-t * 50)  # 1000 Hz
    low_click = np.sin(2 * np.pi * 800 * t) * np.exp(-t * 50)    # 800 Hz

    # Create output array
    metronome = np.zeros(total_samples)

    # Place clicks at beat positions
    beat_count = 0
    position = 0
    while position < total_samples:
        click = high_click if beat_count % 4 == 0 else low_click
        end_pos = min(position + len(click), total_samples)
        metronome[position:end_pos] = click[:end_pos - position]
        position += samples_per_beat
        beat_count += 1

    # Normalize
    metronome = metronome / np.max(np.abs(metronome)) * 0.8

    sf.write(output_path, metronome, sr)
    return output_path


def separate_audio_simple(audio_path: str, output_dir: str) -> dict:
    """
    Simple frequency-based separation as fallback.
    Separates into approximate guitar (mid frequencies) and other (bass + high).
    """
    y, sr = librosa.load(audio_path, sr=44100, mono=False)

    # If mono, duplicate to stereo
    if y.ndim == 1:
        y = np.stack([y, y])

    # Convert to mono for processing
    y_mono = librosa.to_mono(y)

    # Use STFT for frequency separation
    D = librosa.stft(y_mono)

    # Create frequency bins
    freqs = librosa.fft_frequencies(sr=sr)

    # Guitar typically sits in 80Hz - 5000Hz range
    guitar_low = 80
    guitar_high = 5000

    # Create masks
    guitar_mask = (freqs >= guitar_low) & (freqs <= guitar_high)
    other_mask = ~guitar_mask

    # Apply masks
    D_guitar = D.copy()
    D_other = D.copy()

    D_guitar[~guitar_mask, :] = 0
    D_other[~other_mask, :] = 0

    # Inverse STFT
    y_guitar = librosa.istft(D_guitar)
    y_other = librosa.istft(D_other)

    # Save files
    guitar_path = os.path.join(output_dir, "guitar.wav")
    other_path = os.path.join(output_dir, "other.wav")
    original_path = os.path.join(output_dir, "original.wav")

    sf.write(guitar_path, y_guitar, sr)
    sf.write(other_path, y_other, sr)
    sf.write(original_path, y_mono, sr)

    return {
        "guitar": guitar_path,
        "other": other_path,
        "original": original_path
    }


def separate_audio_demucs(audio_path: str, output_dir: str) -> dict:
    """
    Separate audio using Demucs for high-quality stem separation.
    Falls back to simple separation if Demucs fails.
    """
    try:
        import demucs.separate
        import subprocess

        # Run demucs separation
        result = subprocess.run(
            [
                "python", "-m", "demucs.separate",
                "-n", "htdemucs",
                "--two-stems", "other",
                "-o", output_dir,
                audio_path
            ],
            capture_output=True,
            text=True,
            timeout=600  # 10 minute timeout
        )

        if result.returncode != 0:
            print(f"Demucs failed: {result.stderr}")
            raise Exception("Demucs separation failed")

        # Find the separated files
        audio_name = Path(audio_path).stem
        demucs_output = Path(output_dir) / "htdemucs" / audio_name

        # Demucs with two-stems outputs "vocals" and "no_vocals" or similar
        # We'll treat one as guitar-like and other as accompaniment
        vocals_path = demucs_output / "vocals.wav"
        no_vocals_path = demucs_output / "no_vocals.wav"

        # Copy to standard locations
        guitar_path = os.path.join(output_dir, "guitar.wav")
        other_path = os.path.join(output_dir, "other.wav")

        if vocals_path.exists():
            shutil.copy(vocals_path, guitar_path)
            shutil.copy(no_vocals_path, other_path)
        else:
            # Try other stem names
            for stem_file in demucs_output.glob("*.wav"):
                if "vocal" in stem_file.name.lower() or "guitar" in stem_file.name.lower():
                    shutil.copy(stem_file, guitar_path)
                else:
                    shutil.copy(stem_file, other_path)

        # Also save original
        y, sr = librosa.load(audio_path, sr=44100, mono=True)
        original_path = os.path.join(output_dir, "original.wav")
        sf.write(original_path, y, sr)

        return {
            "guitar": guitar_path,
            "other": other_path,
            "original": original_path
        }

    except Exception as e:
        print(f"Demucs separation failed, using simple separation: {e}")
        return separate_audio_simple(audio_path, output_dir)


@app.post("/api/upload")
async def upload_audio(file: UploadFile = File(...)):
    """Upload an audio file and process it."""

    # Validate file type
    if not file.filename.lower().endswith(('.mp3', '.wav', '.m4a', '.ogg', '.flac')):
        raise HTTPException(status_code=400, detail="Unsupported audio format")

    # Generate unique ID for this upload
    file_id = str(uuid.uuid4())

    # Create directories
    upload_path = UPLOAD_DIR / f"{file_id}_{file.filename}"
    process_dir = PROCESSED_DIR / file_id
    process_dir.mkdir(exist_ok=True)

    # Save uploaded file
    with open(upload_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    try:
        # Detect BPM
        bpm = detect_bpm(str(upload_path))

        # Get audio duration
        y, sr = librosa.load(str(upload_path), sr=None, mono=True)
        duration = librosa.get_duration(y=y, sr=sr)

        # Generate metronome
        metronome_path = str(process_dir / "metronome.wav")
        generate_metronome(bpm, duration, metronome_path)

        # Separate audio (use simple separation by default, faster)
        # Set USE_DEMUCS=true environment variable for better quality
        use_demucs = os.environ.get("USE_DEMUCS", "false").lower() == "true"

        if use_demucs:
            stems = separate_audio_demucs(str(upload_path), str(process_dir))
        else:
            stems = separate_audio_simple(str(upload_path), str(process_dir))

        # Clean up the uploaded file after successful processing
        if upload_path.exists():
            upload_path.unlink()

        return {
            "id": file_id,
            "filename": file.filename,
            "bpm": round(bpm, 1),
            "duration": round(duration, 2),
            "stems": {
                "guitar": f"/processed/{file_id}/guitar.wav",
                "other": f"/processed/{file_id}/other.wav",
                "original": f"/processed/{file_id}/original.wav",
                "metronome": f"/processed/{file_id}/metronome.wav"
            }
        }

    except Exception as e:
        # Clean up on error
        if upload_path.exists():
            upload_path.unlink()
        if process_dir.exists():
            shutil.rmtree(process_dir)
        raise HTTPException(status_code=500, detail=f"Processing failed: {str(e)}")


@app.get("/api/files/{file_id}")
async def get_file_info(file_id: str):
    """Get information about a processed file."""
    process_dir = PROCESSED_DIR / file_id

    if not process_dir.exists():
        raise HTTPException(status_code=404, detail="File not found")

    stems = {}
    for stem in ["guitar", "other", "original", "metronome"]:
        stem_path = process_dir / f"{stem}.wav"
        if stem_path.exists():
            stems[stem] = f"/processed/{file_id}/{stem}.wav"

    return {
        "id": file_id,
        "stems": stems
    }


@app.delete("/api/files/{file_id}")
async def delete_file(file_id: str):
    """Delete a processed file and its stems."""
    process_dir = PROCESSED_DIR / file_id

    if process_dir.exists():
        shutil.rmtree(process_dir)

    # Also remove any upload files
    for f in UPLOAD_DIR.glob(f"{file_id}_*"):
        f.unlink()

    return {"status": "deleted"}


@app.get("/api/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
