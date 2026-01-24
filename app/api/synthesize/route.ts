import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'

const SYNTHESIS_PROMPTS = {
  early: `You're analyzing voice memo transcripts to help someone discover patterns in their thinking.

This is Day {dayNumber} of their 30-day POV-building exercise.

Here are their entries so far:

{entries}

Your task:
1. What topics keep coming up? (Not categories, but specific themes within their thinking)
2. What questions are they circling around without answering?
3. What's the most interesting or surprising thread you see emerging?

Write in second person ("You've been thinking about..."). Be direct, not fluffy. Point out the real patterns, even uncomfortable ones. 2-3 short paragraphs max.`,

  contradictions: `You're analyzing voice memo transcripts to help someone find contradictions and tensions in their thinking.

This is Day {dayNumber} of their 30-day POV-building exercise.

Here are their entries so far:

{entries}

Your task:
1. Where do they contradict themselves? (Not mistakes—genuine tensions in their worldview)
2. What are they avoiding or dancing around?
3. What belief seems to be forming that they haven't articulated yet?

Write in second person. Be direct, even provocative. These contradictions are where interesting POVs live. 2-3 short paragraphs max.`,

  pov_formation: `You're helping someone articulate their emerging point of view based on weeks of voice memos.

This is Day {dayNumber} of their 30-day POV-building exercise.

Here are their entries:

{entries}

Your task:
1. What 2-3 strong opinions have they developed?
2. What's their unique angle on their field/interests?
3. Draft 2-3 "POV statements" they could use as content anchors

Format the POV statements as quotable phrases they could actually use. Write in second person. Be specific and actionable. 3-4 short paragraphs max.`,

  final: `You're helping someone crystallize their personal brand voice after 30 days of voice memos.

Here are all their entries:

{entries}

Your task:
1. Summarize their core worldview in 2-3 sentences
2. List their 5 strongest, most differentiated opinions
3. Suggest 10 specific content angles based on what they actually think
4. Describe their "voice" — how they talk, what makes them distinctive

This is the culmination of their 30-day exercise. Make it useful and specific. They should be able to use this as a content strategy foundation.`
}

function getPromptForDay(dayNumber: number): string {
  if (dayNumber <= 7) return SYNTHESIS_PROMPTS.early
  if (dayNumber <= 14) return SYNTHESIS_PROMPTS.contradictions
  if (dayNumber <= 28) return SYNTHESIS_PROMPTS.pov_formation
  return SYNTHESIS_PROMPTS.final
}

export async function POST(request: NextRequest) {
  try {
    // Create clients inside the function, not at top level
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_KEY!
    )
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! })
    
    // Get all processed entries
    const { data: entries, error } = await supabase
      .from('entries')
      .select('*')
      .eq('processed', true)
      .order('created_at', { ascending: true })
    
    if (error) {
      return NextResponse.json({ error: 'Database error' }, { status: 500 })
    }

    if (!entries || entries.length === 0) {
      return NextResponse.json({
        success: true,
        dayNumber: 1,
        synthesis: null,
        entryCount: 0,
        message: 'No processed entries found yet'
      })
    }
    
    // Calculate day number based on first entry
    const firstEntry = new Date(entries[0].created_at)
    const now = new Date()
    const dayNumber = Math.ceil((now.getTime() - firstEntry.getTime()) / (1000 * 60 * 60 * 24)) || 1
    
    // Format entries for the prompt
    const entriesText = entries.map((e, i) => {
      const date = new Date(e.created_at).toLocaleDateString()
      return `--- Entry ${i + 1} (${date}) ---
Buckets: ${e.buckets?.join(', ') || 'uncategorized'}
Core insight: ${e.core_insight || 'none'}
Transcript: ${e.transcript || 'no transcript'}`
    }).join('\n\n')
    
    // Get appropriate prompt
    const promptTemplate = getPromptForDay(dayNumber)
    const prompt = promptTemplate
      .replace('{dayNumber}', String(dayNumber))
      .replace('{entries}', entriesText)
    
    // Generate synthesis
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [{ role: 'user', content: prompt }],
    })
    
    const synthesisText = response.content[0].type === 'text' ? response.content[0].text : ''

    if (!synthesisText) {
      return NextResponse.json({ error: 'Failed to generate synthesis text' }, { status: 500 })
    }

    // Save synthesis
    await supabase
      .from('syntheses')
      .insert({
        day_number: dayNumber,
        prompt_type: dayNumber <= 7 ? 'early' : dayNumber <= 14 ? 'contradictions' : dayNumber <= 28 ? 'pov_formation' : 'final',
        content: synthesisText,
        entry_count: entries.length,
      })
    
    return NextResponse.json({
      success: true,
      dayNumber,
      synthesis: synthesisText,
      entryCount: entries.length,
    })
    
  } catch (error) {
    console.error('Synthesis error:', error)
    return NextResponse.json({ error: 'Synthesis failed' }, { status: 500 })
  }
}
