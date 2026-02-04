# Guitar Practice App - AI Context

## Overview
A full-stack web application for guitar practice that separates audio stems, detects BPM, and provides a metronome with volume mixing capabilities.

## Tech Stack
- **Frontend**: React 19, Vite 7, Tailwind CSS 4
- **Backend**: Python 3, FastAPI, Uvicorn
- **Audio Processing**: librosa, soundfile, scipy, numpy, pydub
- **Optional**: Demucs for AI-powered stem separation

## Architecture

### Backend (`/backend/main.py`)
Single-file FastAPI application with:
- `detect_bpm()` - librosa beat tracking
- `generate_metronome()` - NumPy/scipy click generation
- `separate_audio_simple()` - STFT-based frequency separation (default)
- `separate_audio_demucs()` - AI stem separation (optional)

REST endpoints:
- `POST /api/upload` - Upload and process audio
- `GET /api/files/{id}` - Get processed file info
- `DELETE /api/files/{id}` - Delete processed files
- `GET /api/health` - Health check

### Frontend (`/frontend/src/`)
- `App.jsx` - Root component, manages upload/player state
- `components/FileUpload.jsx` - Drag-and-drop file upload
- `components/AudioPlayer.jsx` - Full audio player with:
  - Web Audio API metronome (precise timing)
  - HTML Audio elements for stem playback
  - Volume mixer (guitar/other/metronome)
  - BPM adjustment and tap tempo
  - Beat offset control

## Development Commands

```bash
# Backend
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py  # Runs on :8000

# Frontend
cd frontend
npm install
npm run dev  # Runs on :5173
```

## Key Design Decisions
1. **Frequency-based separation by default** - Fast and works for most cases. Demucs is optional via `USE_DEMUCS=true` env var.
2. **Web Audio API for metronome** - HTML audio elements can't provide precise enough timing for a metronome.
3. **Vertical volume sliders** - Mimics professional DAW/mixer UI conventions.
4. **Monorepo structure** - Frontend and backend in same repo for easier development.

## Audio Processing Details
- Guitar frequencies isolated: 80Hz - 5000Hz
- Metronome click: 1000Hz downbeat, 800Hz regular beat
- Uses STFT (Short-Time Fourier Transform) for separation
- All processed audio output as 44.1kHz WAV

## File Storage
- `/uploads/` - Temporary uploaded files (cleaned up after processing)
- `/processed/{uuid}/` - Processed stems (guitar.wav, other.wav, original.wav, metronome.wav)

## Common Issues
- **AudioContext suspended**: Browser requires user interaction before playing audio
- **CORS errors**: Backend only allows localhost:5173 and localhost:3000
- **librosa tempo return type**: Different versions return scalar vs array, code handles both
