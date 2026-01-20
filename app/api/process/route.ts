import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import OpenAI from 'openai'
import Anthropic from '@anthropic-ai/sdk'

const CATEGORIZE_PROMPT = `You are helping someone build their personal brand voice by categorizing their raw thoughts.

They just recorded a voice memo. Here's the transcript:

<transcript>
{transcript}
</transcript>

Categorize this into one or more of these buckets:
- building: Work projects, client work, things they're making
- opportunities: Business ideas, market observations, arbitrage
- creator_pov: Content ideas, marketing takes, opinions to develop
- processing: Personal stuff, family, things they're working through
- realizations: Aha moments, pattern recognition, beliefs crystallizing

Also extract:
1. The core insight or main point (1-2 sentences)
2. Any strong opinions expressed
3. Questions this raises (explicit or implicit)

Respond in JSON format:
{
  "buckets": ["bucket1", "bucket2"],
  "core_insight": "The main point in 1-2 sentences",
  "opinions": ["opinion 1", "opinion 2"],
  "questions_raised": ["question 1", "question 2"]
}`

export async function POST(request: NextRequest) {
  try {
    const { entryId } = await request.json()
    
    if (!entryId) {
      return NextResponse.json({ error: 'Entry ID required' }, { status: 400 })
    }
    
    // Create clients inside the function, not at top level
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    )
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY! })
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
    
    // Get the entry
    const { data: entry, error: fetchError } = await supabase
      .from('entries')
      .select('*')
      .eq('id', entryId)
      .single()
    
    if (fetchError || !entry) {
      return NextResponse.json({ error: 'Entry not found' }, { status: 404 })
    }
    
    // Download the audio file
    const audioResponse = await fetch(entry.audio_url)
    const audioBuffer = await audioResponse.arrayBuffer()
    
    // Transcribe with Whisper
    const transcription = await openai.audio.transcriptions.create({
      file: new File([audioBuffer], 'audio.webm', { type: 'audio/webm' }),
      model: 'whisper-1',
    })
    
    const transcript = transcription.text
    
    // Categorize with Claude
    const analysis = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [{
        role: 'user',
        content: CATEGORIZE_PROMPT.replace('{transcript}', transcript),
      }],
    })
    
    const responseText = analysis.content[0].type === 'text' ? analysis.content[0].text : ''
    let parsed
    try {
      const match = responseText.match(/\{[\s\S]*\}/)
      parsed = match ? JSON.parse(match[0]) : { buckets: ['realizations'], core_insight: transcript.slice(0, 200) }
    } catch {
      parsed = { buckets: ['realizations'], core_insight: transcript.slice(0, 200) }
    }
    
    await supabase.from('entries').update({
      transcript,
      core_insight: parsed.core_insight,
      buckets: parsed.buckets,
      processed: true,
      metadata: { opinions: parsed.opinions, questions_raised: parsed.questions_raised },
    }).eq('id', entryId)
    
    return NextResponse.json({ success: true, transcript, analysis: parsed })
  } catch (error) {
    console.error('Processing error:', error)
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 })
  }
}
