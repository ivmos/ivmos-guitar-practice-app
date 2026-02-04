import { useState, useRef, useEffect, useCallback } from 'react'

const API_BASE = 'http://localhost:8000'

function VolumeSlider({ label, value, onChange, color }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <label className="text-sm text-gray-300 font-medium">{label}</label>
      <div className="relative h-32 w-8 bg-gray-700 rounded-full overflow-hidden">
        <div
          className={`absolute bottom-0 left-0 right-0 ${color} transition-all duration-100`}
          style={{ height: `${value * 100}%` }}
        />
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          style={{
            writingMode: 'vertical-lr',
            direction: 'rtl',
          }}
        />
      </div>
      <span className="text-xs text-gray-400">{Math.round(value * 100)}%</span>
    </div>
  )
}

function AudioPlayer({ audioData, onReset }) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(audioData.duration || 0)
  const [isLoaded, setIsLoaded] = useState(false)

  // Volume states
  const [guitarVolume, setGuitarVolume] = useState(0.3)
  const [otherVolume, setOtherVolume] = useState(1)
  const [metronomeVolume, setMetronomeVolume] = useState(0.5)

  // Metronome controls
  const [bpm, setBpm] = useState(audioData.bpm)
  const [beatOffset, setBeatOffset] = useState(0) // Offset in ms

  // Audio elements (simpler than Web Audio API for basic playback)
  const guitarAudioRef = useRef(null)
  const otherAudioRef = useRef(null)

  // Web Audio for metronome (real-time generation)
  const audioContextRef = useRef(null)
  const metronomeIntervalRef = useRef(null)
  const nextBeatTimeRef = useRef(0)

  // Refs for current values (to avoid stale closures)
  const isPlayingRef = useRef(false)
  const bpmRef = useRef(bpm)
  const beatOffsetRef = useRef(beatOffset)
  const metronomeVolumeRef = useRef(metronomeVolume)

  // Keep refs in sync
  useEffect(() => { isPlayingRef.current = isPlaying }, [isPlaying])
  useEffect(() => { bpmRef.current = bpm }, [bpm])
  useEffect(() => { beatOffsetRef.current = beatOffset }, [beatOffset])
  useEffect(() => { metronomeVolumeRef.current = metronomeVolume }, [metronomeVolume])

  // Initialize audio elements
  useEffect(() => {
    guitarAudioRef.current = new Audio(`${API_BASE}${audioData.stems.guitar}`)
    otherAudioRef.current = new Audio(`${API_BASE}${audioData.stems.other}`)

    const guitar = guitarAudioRef.current
    const other = otherAudioRef.current

    let loadedCount = 0
    const onCanPlay = () => {
      loadedCount++
      if (loadedCount >= 2) {
        setDuration(Math.max(guitar.duration, other.duration))
        setIsLoaded(true)
      }
    }

    guitar.addEventListener('canplaythrough', onCanPlay)
    other.addEventListener('canplaythrough', onCanPlay)

    guitar.addEventListener('ended', () => {
      setIsPlaying(false)
      setCurrentTime(0)
    })

    // Initialize Web Audio Context for metronome
    audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)()

    return () => {
      guitar.pause()
      other.pause()
      guitar.removeEventListener('canplaythrough', onCanPlay)
      other.removeEventListener('canplaythrough', onCanPlay)
      if (metronomeIntervalRef.current) {
        clearInterval(metronomeIntervalRef.current)
      }
      if (audioContextRef.current) {
        audioContextRef.current.close()
      }
    }
  }, [audioData])

  // Update audio volumes
  useEffect(() => {
    if (guitarAudioRef.current) guitarAudioRef.current.volume = guitarVolume
  }, [guitarVolume])

  useEffect(() => {
    if (otherAudioRef.current) otherAudioRef.current.volume = otherVolume
  }, [otherVolume])

  // Update time display
  useEffect(() => {
    let animationFrame
    const updateTime = () => {
      if (guitarAudioRef.current && isPlayingRef.current) {
        setCurrentTime(guitarAudioRef.current.currentTime)
        animationFrame = requestAnimationFrame(updateTime)
      }
    }

    if (isPlaying) {
      animationFrame = requestAnimationFrame(updateTime)
    }

    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame)
    }
  }, [isPlaying])

  // Play a single metronome click
  const playClick = useCallback((time, isDownbeat = false) => {
    const ctx = audioContextRef.current
    if (!ctx || metronomeVolumeRef.current === 0) return

    const oscillator = ctx.createOscillator()
    const gainNode = ctx.createGain()

    oscillator.connect(gainNode)
    gainNode.connect(ctx.destination)

    // Higher pitch for downbeat
    oscillator.frequency.value = isDownbeat ? 1000 : 800
    oscillator.type = 'sine'

    // Click envelope
    const clickDuration = 0.03
    gainNode.gain.setValueAtTime(metronomeVolumeRef.current * 0.5, time)
    gainNode.gain.exponentialRampToValueAtTime(0.001, time + clickDuration)

    oscillator.start(time)
    oscillator.stop(time + clickDuration)
  }, [])

  // Metronome scheduler
  const startMetronome = useCallback((startTime) => {
    const ctx = audioContextRef.current
    if (!ctx) return

    const beatInterval = 60 / bpmRef.current
    const offsetSeconds = beatOffsetRef.current / 1000

    // Calculate first beat time
    nextBeatTimeRef.current = ctx.currentTime + offsetSeconds
    let beatCount = 0

    // Schedule ahead buffer
    const scheduleAhead = 0.1

    const scheduler = () => {
      while (nextBeatTimeRef.current < ctx.currentTime + scheduleAhead) {
        if (isPlayingRef.current) {
          playClick(nextBeatTimeRef.current, beatCount % 4 === 0)
          nextBeatTimeRef.current += beatInterval
          beatCount++
        }
      }
    }

    metronomeIntervalRef.current = setInterval(scheduler, 25)
  }, [playClick])

  const stopMetronome = useCallback(() => {
    if (metronomeIntervalRef.current) {
      clearInterval(metronomeIntervalRef.current)
      metronomeIntervalRef.current = null
    }
  }, [])

  const togglePlayPause = useCallback(async () => {
    const guitar = guitarAudioRef.current
    const other = otherAudioRef.current
    const ctx = audioContextRef.current

    if (!guitar || !other || !isLoaded) return

    if (ctx?.state === 'suspended') {
      await ctx.resume()
    }

    if (isPlaying) {
      // Pause
      guitar.pause()
      other.pause()
      stopMetronome()
      setIsPlaying(false)
    } else {
      // Play
      guitar.play()
      other.play()
      setIsPlaying(true)
      startMetronome(guitar.currentTime)
    }
  }, [isPlaying, isLoaded, startMetronome, stopMetronome])

  const handleSeek = useCallback((e) => {
    const newTime = parseFloat(e.target.value)
    setCurrentTime(newTime)

    if (guitarAudioRef.current) guitarAudioRef.current.currentTime = newTime
    if (otherAudioRef.current) otherAudioRef.current.currentTime = newTime

    // Restart metronome if playing
    if (isPlaying) {
      stopMetronome()
      startMetronome(newTime)
    }
  }, [isPlaying, startMetronome, stopMetronome])

  // Restart metronome when BPM or offset changes during playback
  // Note: stopMetronome and startMetronome use refs internally for current values,
  // so we intentionally only trigger on bpm/beatOffset changes
  useEffect(() => {
    if (isPlaying) {
      stopMetronome()
      startMetronome(guitarAudioRef.current?.currentTime || 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bpm, beatOffset])

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore if user is typing in an input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return

      if (e.code === 'Space') {
        e.preventDefault()
        togglePlayPause()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [togglePlayPause])

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  // Tap tempo
  const tapTimesRef = useRef([])
  const handleTapTempo = useCallback(() => {
    const now = Date.now()
    const taps = tapTimesRef.current

    // Reset if last tap was more than 2 seconds ago
    if (taps.length > 0 && now - taps[taps.length - 1] > 2000) {
      tapTimesRef.current = []
    }

    taps.push(now)

    // Keep last 8 taps
    if (taps.length > 8) taps.shift()

    // Calculate BPM from taps
    if (taps.length >= 2) {
      const intervals = []
      for (let i = 1; i < taps.length; i++) {
        intervals.push(taps[i] - taps[i - 1])
      }
      const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length
      const newBpm = Math.round(60000 / avgInterval)
      if (newBpm >= 40 && newBpm <= 240) {
        setBpm(newBpm)
      }
    }
  }, [])

  return (
    <div className="max-w-4xl mx-auto">
      {/* File info */}
      <div className="bg-gray-800/50 rounded-xl p-6 mb-6">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h2 className="text-xl font-semibold text-white mb-1">
              {audioData.filename}
            </h2>
            <p className="text-gray-400 text-sm">
              Detected BPM: {audioData.bpm} | Current: <span className="text-purple-400 font-medium">{bpm}</span>
            </p>
          </div>
          <button
            onClick={onReset}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Loading indicator */}
        {!isLoaded && (
          <div className="text-center py-4 text-gray-400">
            Loading audio files...
          </div>
        )}

        {/* Progress bar */}
        <div className="mb-4">
          <input
            type="range"
            min="0"
            max={duration || 1}
            step="0.1"
            value={currentTime}
            onChange={handleSeek}
            disabled={!isLoaded}
            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-purple-500 disabled:opacity-50"
          />
          <div className="flex justify-between text-sm text-gray-400 mt-1">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Play controls */}
        <div className="flex justify-center">
          <button
            onClick={togglePlayPause}
            disabled={!isLoaded}
            className="w-16 h-16 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 rounded-full flex items-center justify-center transition-colors"
          >
            {isPlaying ? (
              <svg className="w-8 h-8 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
              </svg>
            ) : (
              <svg className="w-8 h-8 text-white ml-1" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Metronome controls */}
      <div className="bg-gray-800/50 rounded-xl p-6 mb-6">
        <h3 className="text-lg font-medium text-white mb-4 text-center">
          Metronome Settings
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* BPM Control */}
          <div>
            <label className="block text-sm text-gray-300 mb-2">
              BPM: {bpm}
            </label>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setBpm(Math.max(40, bpm - 1))}
                className="w-10 h-10 bg-gray-700 hover:bg-gray-600 rounded-lg text-white font-bold"
              >
                -
              </button>
              <input
                type="range"
                min="40"
                max="240"
                value={bpm}
                onChange={(e) => setBpm(parseInt(e.target.value))}
                className="flex-1 h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-green-500"
              />
              <button
                onClick={() => setBpm(Math.min(240, bpm + 1))}
                className="w-10 h-10 bg-gray-700 hover:bg-gray-600 rounded-lg text-white font-bold"
              >
                +
              </button>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => setBpm(audioData.bpm)}
                className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm text-gray-300"
              >
                Reset
              </button>
              <button
                onClick={handleTapTempo}
                className="px-3 py-1 bg-green-700 hover:bg-green-600 rounded text-sm text-white"
              >
                Tap Tempo
              </button>
            </div>
          </div>

          {/* Beat Offset Control */}
          <div>
            <label className="block text-sm text-gray-300 mb-2">
              Beat Offset: {beatOffset > 0 ? '+' : ''}{beatOffset}ms
            </label>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setBeatOffset(Math.max(-500, beatOffset - 10))}
                className="w-10 h-10 bg-gray-700 hover:bg-gray-600 rounded-lg text-white font-bold"
              >
                -
              </button>
              <input
                type="range"
                min="-500"
                max="500"
                value={beatOffset}
                onChange={(e) => setBeatOffset(parseInt(e.target.value))}
                className="flex-1 h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-yellow-500"
              />
              <button
                onClick={() => setBeatOffset(Math.min(500, beatOffset + 10))}
                className="w-10 h-10 bg-gray-700 hover:bg-gray-600 rounded-lg text-white font-bold"
              >
                +
              </button>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => setBeatOffset(0)}
                className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm text-gray-300"
              >
                Reset
              </button>
              <button
                onClick={() => setBeatOffset(Math.max(-500, beatOffset - 50))}
                className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm text-gray-300"
              >
                -50ms
              </button>
              <button
                onClick={() => setBeatOffset(Math.min(500, beatOffset + 50))}
                className="px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded text-sm text-gray-300"
              >
                +50ms
              </button>
            </div>
          </div>
        </div>

        <p className="text-gray-500 text-sm mt-4 text-center">
          Adjust beat offset to align the metronome with the music. Use Tap Tempo to set BPM manually.
        </p>
      </div>

      {/* Volume controls */}
      <div className="bg-gray-800/50 rounded-xl p-6">
        <h3 className="text-lg font-medium text-white mb-6 text-center">
          Volume Mixer
        </h3>
        <div className="flex justify-center gap-12">
          <VolumeSlider
            label="Guitar"
            value={guitarVolume}
            onChange={setGuitarVolume}
            color="bg-orange-500"
          />
          <VolumeSlider
            label="Other"
            value={otherVolume}
            onChange={setOtherVolume}
            color="bg-blue-500"
          />
          <VolumeSlider
            label="Metronome"
            value={metronomeVolume}
            onChange={setMetronomeVolume}
            color="bg-green-500"
          />
        </div>
      </div>

      {/* Quick presets */}
      <div className="mt-6 flex justify-center gap-4 flex-wrap">
        <button
          onClick={() => {
            setGuitarVolume(0)
            setOtherVolume(1)
            setMetronomeVolume(0.5)
          }}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
        >
          Mute Guitar
        </button>
        <button
          onClick={() => {
            setGuitarVolume(0.3)
            setOtherVolume(1)
            setMetronomeVolume(0.5)
          }}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
        >
          Low Guitar
        </button>
        <button
          onClick={() => {
            setGuitarVolume(1)
            setOtherVolume(1)
            setMetronomeVolume(0)
          }}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
        >
          Full Mix
        </button>
        <button
          onClick={() => {
            setGuitarVolume(1)
            setOtherVolume(0)
            setMetronomeVolume(0)
          }}
          className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-200 rounded-lg text-sm transition-colors"
        >
          Guitar Only
        </button>
      </div>
    </div>
  )
}

export default AudioPlayer
