'use client'

import { useState, useEffect } from 'react'
import { useRecorder, formatDuration } from '@/lib/useRecorder'
import { getSupabase, BUCKETS, BucketKey } from '@/lib/supabase'

type Entry = {
  id: string
  created_at: string
  audio_url: string
  transcript: string | null
  core_insight: string | null
  buckets: string[]
  processed: boolean
  duration_seconds: number
}

type View = 'record' | 'entries' | 'synthesis'

export default function Home() {
  const [view, setView] = useState<View>('record')
  const [entries, setEntries] = useState<Entry[]>([])
  const [isUploading, setIsUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<string | null>(null)
  const [dayNumber, setDayNumber] = useState(1)
  
  const { isRecording, duration, startRecording, stopRecording, error } = useRecorder()

  useEffect(() => {
    loadEntries()
    calculateDayNumber()
  }, [])

  const calculateDayNumber = async () => {
    const supabase = getSupabase()
    const { data } = await supabase
      .from('entries')
      .select('created_at')
      .order('created_at', { ascending: true })
      .limit(1)
    
    if (data && data.length > 0) {
      const firstEntry = new Date(data[0].created_at)
      const now = new Date()
      const diffDays = Math.ceil((now.getTime() - firstEntry.getTime()) / (1000 * 60 * 60 * 24))
      setDayNumber(Math.max(1, diffDays))
    }
  }

  const loadEntries = async () => {
    const supabase = getSupabase()
    const { data } = await supabase
      .from('entries')
      .select('*')
      .order('created_at', { ascending: false })
    
    if (data) setEntries(data)
  }

  const handleRecordToggle = async () => {
    if (isRecording) {
      const audioBlob = await stopRecording()
      if (audioBlob) await uploadEntry(audioBlob)
    } else {
      await startRecording()
    }
  }

  const uploadEntry = async (audioBlob: Blob) => {
    setIsUploading(true)
    setUploadStatus('Uploading...')
    
    try {
      const supabase = getSupabase()
      const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.webm`
      
      const { error: uploadError } = await supabase.storage
        .from('audio')
        .upload(filename, audioBlob, { contentType: 'audio/webm' })
      
      if (uploadError) throw uploadError
      
      const { data: { publicUrl } } = supabase.storage
        .from('audio')
        .getPublicUrl(filename)
      
      setUploadStatus('Processing...')
      
      const { data: entry, error: dbError } = await supabase
        .from('entries')
        .insert({
          audio_url: publicUrl,
          duration_seconds: duration,
          processed: false,
          buckets: [],
        })
        .select()
        .single()
      
      if (dbError) throw dbError
      
      fetch('/api/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: entry.id }),
      })
      
      setUploadStatus('Done!')
      setTimeout(() => setUploadStatus(null), 2000)
      loadEntries()
      
    } catch (err) {
      console.error('Upload failed:', err)
      setUploadStatus('Failed')
      setTimeout(() => setUploadStatus(null), 3000)
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <main className="min-h-screen flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between border-b border-zinc-800">
        <div>
          <h1 className="text-lg font-semibold">POV Machine</h1>
          <p className="text-xs text-zinc-500">Day {dayNumber} of 30</p>
        </div>
        <div className="flex gap-2">
          {(['record', 'entries', 'synthesis'] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-sm rounded-lg capitalize ${
                view === v ? 'bg-zinc-800 text-white' : 'text-zinc-500'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </header>

      {view === 'record' && (
        <div className="flex-1 flex flex-col items-center justify-center px-6">
          {error && (
            <div className="mb-8 px-4 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}
          
          {uploadStatus && (
            <div className="mb-8 px-4 py-2 bg-zinc-800 rounded-lg text-zinc-300 text-sm">
              {uploadStatus}
            </div>
          )}

          <div className={`mb-8 font-mono text-5xl ${isRecording ? 'text-red-500' : 'text-zinc-600'}`}>
            {formatDuration(duration)}
          </div>

          <button
            onClick={handleRecordToggle}
            disabled={isUploading}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-all ${
              isRecording ? 'bg-red-500/20 border-2 border-red-500' : 'bg-zinc-800'
            } ${isUploading ? 'opacity-50' : ''}`}
          >
            {isRecording ? (
              <div className="w-6 h-6 rounded-sm bg-red-500" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-red-500" />
            )}
          </button>

          <p className="mt-8 text-zinc-500 text-sm">
            {isRecording ? 'Tap to stop' : 'Tap to record'}
          </p>

          <div className="mt-auto mb-8 flex gap-8 text-center">
            <div>
              <p className="text-2xl font-semibold">{entries.length}</p>
              <p className="text-xs text-zinc-500">entries</p>
            </div>
            <div>
              <p className="text-2xl font-semibold">{entries.filter(e => e.processed).length}</p>
              <p className="text-xs text-zinc-500">processed</p>
            </div>
          </div>
        </div>
      )}

      {view === 'entries' && (
        <div className="flex-1 overflow-auto px-4 py-4">
          {entries.length === 0 ? (
            <p className="text-center text-zinc-500 mt-20">No entries yet</p>
          ) : (
            <div className="space-y-3">
              {entries.map((entry) => (
                <div key={entry.id} className="p-4 bg-zinc-900 rounded-xl border border-zinc-800">
                  <div className="flex justify-between mb-2 text-xs text-zinc-500">
                    <span>{new Date(entry.created_at).toLocaleDateString()}</span>
                    <span>{formatDuration(entry.duration_seconds)}</span>
                  </div>
                  {entry.core_insight ? (
                    <p className="text-sm">{entry.core_insight}</p>
                  ) : entry.transcript ? (
                    <p className="text-sm text-zinc-400 line-clamp-3">{entry.transcript}</p>
                  ) : (
                    <p className="text-sm text-zinc-600 italic">Processing...</p>
                  )}
                  {entry.buckets?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {entry.buckets.map((b) => {
                        const bucket = BUCKETS[b as BucketKey]
                        return bucket ? (
                          <span key={b} className="px-2 py-1 text-xs bg-zinc-800 rounded-full flex items-center gap-1">
                            <span className={`w-1.5 h-1.5 rounded-full ${bucket.color}`} />
                            {bucket.label}
                          </span>
                        ) : null
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {view === 'synthesis' && (
        <SynthesisView dayNumber={dayNumber} entries={entries} />
      )}
    </main>
  )
}

function SynthesisView({ dayNumber, entries }: { dayNumber: number; entries: Entry[] }) {
  const [synthesis, setSynthesis] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const processedCount = entries.filter(e => e.processed).length
  const totalCount = entries.length

  const generate = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/synthesize', { method: 'POST' })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'Failed to generate synthesis')
        return
      }

      if (data.synthesis) {
        setSynthesis(data.synthesis)
      } else {
        setError(data.message || data.error || 'No synthesis generated')
      }
    } catch (err) {
      console.error(err)
      setError('Network error - please try again')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex-1 overflow-auto px-6 py-6">
      <div className="mb-8">
        <p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Day {dayNumber} of 30</p>
        <h2 className="text-xl font-semibold mb-2">
          {dayNumber <= 7 ? 'Finding Patterns' :
           dayNumber <= 14 ? 'Surfacing Contradictions' :
           dayNumber <= 28 ? 'Forming POV' : 'Crystallizing Voice'}
        </h2>
        <div className="w-full bg-zinc-800 rounded-full h-1.5 mt-3">
          <div
            className="bg-gradient-to-r from-zinc-500 to-zinc-400 h-1.5 rounded-full transition-all duration-500"
            style={{ width: `${Math.min((dayNumber / 30) * 100, 100)}%` }}
          />
        </div>
      </div>

      <div className="mb-8 p-5 bg-zinc-900/50 rounded-2xl border border-zinc-800/50">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-zinc-300">Your buckets</h3>
          <span className="text-xs text-zinc-600">{processedCount} processed</span>
        </div>
        <div className="space-y-3">
          {Object.entries(BUCKETS).map(([id, b]) => {
            const count = entries.filter(e => e.buckets?.includes(id)).length
            return (
              <div key={id} className="flex items-center gap-3">
                <span className={`w-2.5 h-2.5 rounded-full ${b.color}`} />
                <span className="text-sm text-zinc-400 flex-1">{b.label}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${count > 0 ? 'bg-zinc-800 text-zinc-300' : 'text-zinc-600'}`}>
                  {count}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {error && (
        <div className="mb-6 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm flex items-start gap-3">
          <span className="text-red-500 mt-0.5">!</span>
          <span>{error}</span>
        </div>
      )}

      {processedCount >= 3 ? (
        <button
          onClick={generate}
          disabled={loading}
          className="w-full py-4 bg-zinc-800 hover:bg-zinc-700 rounded-xl text-sm font-medium transition-colors disabled:opacity-50 disabled:hover:bg-zinc-800"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-zinc-600 border-t-zinc-300 rounded-full animate-spin" />
              Generating...
            </span>
          ) : 'Generate Synthesis'}
        </button>
      ) : (
        <div className="text-center py-6 px-4 bg-zinc-900/30 rounded-xl border border-zinc-800/50">
          <p className="text-zinc-400 text-sm mb-2">
            {totalCount >= 3
              ? 'Waiting for entries to finish processing'
              : 'Record more entries to unlock synthesis'}
          </p>
          <p className="text-zinc-600 text-xs">
            {processedCount} of 3 entries ready
          </p>
        </div>
      )}

      {synthesis && (
        <div className="mt-8 p-5 bg-zinc-900/50 rounded-2xl border border-zinc-800/50">
          <h3 className="text-sm font-medium text-zinc-300 mb-4">Emerging themes</h3>
          <p className="text-sm text-zinc-400 whitespace-pre-wrap leading-relaxed">{synthesis}</p>
        </div>
      )}
    </div>
  )
}
