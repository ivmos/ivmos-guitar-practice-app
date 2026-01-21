import { useCallback, useState } from 'react'

function FileUpload({ onUpload, isProcessing }) {
  const [isDragging, setIsDragging] = useState(false)
  const [selectedFile, setSelectedFile] = useState(null)

  const handleDragOver = useCallback((e) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleDrop = useCallback((e) => {
    e.preventDefault()
    setIsDragging(false)

    const files = e.dataTransfer.files
    if (files.length > 0) {
      const file = files[0]
      if (isValidAudioFile(file)) {
        setSelectedFile(file)
      }
    }
  }, [])

  const handleFileSelect = useCallback((e) => {
    const file = e.target.files[0]
    if (file && isValidAudioFile(file)) {
      setSelectedFile(file)
    }
  }, [])

  const isValidAudioFile = (file) => {
    const validTypes = ['audio/mpeg', 'audio/wav', 'audio/mp3', 'audio/ogg', 'audio/flac', 'audio/m4a', 'audio/x-m4a']
    const validExtensions = ['.mp3', '.wav', '.ogg', '.flac', '.m4a']
    const extension = '.' + file.name.split('.').pop().toLowerCase()
    return validTypes.includes(file.type) || validExtensions.includes(extension)
  }

  const handleSubmit = () => {
    if (selectedFile) {
      onUpload(selectedFile)
    }
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div
        className={`
          border-2 border-dashed rounded-xl p-12 text-center transition-all duration-200
          ${isDragging
            ? 'border-purple-400 bg-purple-500/20'
            : 'border-gray-600 bg-gray-800/50 hover:border-purple-500 hover:bg-gray-800'
          }
        `}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="mb-4">
          <svg
            className="w-16 h-16 mx-auto text-purple-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
            />
          </svg>
        </div>

        {selectedFile ? (
          <div className="space-y-4">
            <p className="text-white text-lg font-medium">{selectedFile.name}</p>
            <p className="text-gray-400 text-sm">
              {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
            </p>
            <div className="flex gap-4 justify-center">
              <button
                onClick={() => setSelectedFile(null)}
                className="px-4 py-2 text-gray-300 hover:text-white transition-colors"
                disabled={isProcessing}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={isProcessing}
                className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {isProcessing ? (
                  <>
                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      />
                    </svg>
                    Processing...
                  </>
                ) : (
                  'Process Audio'
                )}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="text-gray-300 text-lg mb-2">
              Drag and drop your audio file here
            </p>
            <p className="text-gray-500 text-sm mb-4">
              or
            </p>
            <label className="inline-block px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium cursor-pointer transition-colors">
              Browse Files
              <input
                type="file"
                className="hidden"
                accept=".mp3,.wav,.ogg,.flac,.m4a,audio/*"
                onChange={handleFileSelect}
              />
            </label>
            <p className="text-gray-500 text-sm mt-4">
              Supported formats: MP3, WAV, OGG, FLAC, M4A
            </p>
          </>
        )}
      </div>

      {isProcessing && (
        <div className="mt-6 text-center">
          <p className="text-gray-300">
            Processing your audio file. This may take a moment...
          </p>
          <p className="text-gray-500 text-sm mt-2">
            Detecting BPM, separating guitar track, and generating metronome
          </p>
        </div>
      )}
    </div>
  )
}

export default FileUpload
