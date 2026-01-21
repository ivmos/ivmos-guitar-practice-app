import { useState } from 'react'
import FileUpload from './components/FileUpload'
import AudioPlayer from './components/AudioPlayer'

function App() {
  const [processedAudio, setProcessedAudio] = useState(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState(null)

  const handleUpload = async (file) => {
    setIsProcessing(true)
    setError(null)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const response = await fetch('http://localhost:8000/api/upload', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.detail || 'Upload failed')
      }

      const data = await response.json()
      setProcessedAudio(data)
    } catch (err) {
      setError(err.message)
      console.error('Upload error:', err)
    } finally {
      setIsProcessing(false)
    }
  }

  const handleReset = () => {
    setProcessedAudio(null)
    setError(null)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-purple-900 to-gray-900">
      <div className="container mx-auto px-4 py-8">
        <header className="text-center mb-12">
          <h1 className="text-4xl font-bold text-white mb-2">
            Guitar Practice Tool
          </h1>
          <p className="text-gray-300">
            Upload a song, separate the guitar track, and practice with a metronome
          </p>
        </header>

        {error && (
          <div className="max-w-2xl mx-auto mb-6 p-4 bg-red-500/20 border border-red-500 rounded-lg text-red-200">
            {error}
          </div>
        )}

        {!processedAudio ? (
          <FileUpload onUpload={handleUpload} isProcessing={isProcessing} />
        ) : (
          <AudioPlayer audioData={processedAudio} onReset={handleReset} />
        )}
      </div>
    </div>
  )
}

export default App
