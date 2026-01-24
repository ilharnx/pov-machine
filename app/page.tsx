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
      } else if (data.message) {
        setError(data.message)
      }
    } catch (err) {
      console.error(err)
      setError('Network error - please try again')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex-1 overflow-auto px-4 py-4">
      <div className="mb-6">
        <h2 className="text-lg font-semibold">Day {dayNumber} Synthesis</h2>
        <p className="text-sm text-zinc-500">
          {dayNumber <= 7 ? 'Finding patterns...' :
           dayNumber <= 14 ? 'Surfacing contradictions...' :
           dayNumber <= 28 ? 'Forming POV...' : 'Crystallizing voice'}
        </p>
      </div>

      <div className="mb-6 p-4 bg-zinc-900 rounded-xl border border-zinc-800">
        <h3 className="text-sm font-medium mb-3">Your buckets</h3>
        {Object.entries(BUCKETS).map(([id, b]) => {
          const count = entries.filter(e => e.buckets?.includes(id)).length
          return (
            <div key={id} className="flex items-center gap-3 mb-2">
              <span className={`w-2 h-2 rounded-full ${b.color}`} />
              <span className="text-sm text-zinc-400 flex-1">{b.label}</span>
              <span className="text-xs text-zinc-600">{count}</span>
            </div>
          )
        })}
      </div>

      {error && (
        <div className="mb-4 px-4 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm">
          {error}
        </div>
      )}

      {processedCount >= 3 ? (
        <button
          onClick={generate}
          disabled={loading}
          className="w-full py-3 bg-zinc-800 rounded-xl text-sm font-medium disabled:opacity-50"
        >
          {loading ? 'Generating...' : 'Generate Synthesis'}
        </button>
      ) : (
        <p className="text-center text-zinc-500 text-sm">
          {entries.length >= 3
            ? `Waiting for entries to process (${processedCount}/3 ready)`
            : `Record ${3 - entries.length} more entries to unlock`}
        </p>
      )}

      {synthesis && (
        <div className="mt-6 p-4 bg-zinc-900 rounded-xl border border-zinc-800">
          <h3 className="text-sm font-medium mb-3">Emerging themes</h3>
          <p className="text-sm text-zinc-300 whitespace-pre-wrap">{synthesis}</p>
        </div>
      )}
    </div>
  )
}
