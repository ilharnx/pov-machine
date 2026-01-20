import { createClient, SupabaseClient } from '@supabase/supabase-js'

export const BUCKETS = {
  building: { label: 'Building', color: 'bg-blue-500' },
  opportunities: { label: 'Opportunities', color: 'bg-green-500' },
  creator_pov: { label: 'Creator/POV', color: 'bg-purple-500' },
  processing: { label: 'Processing', color: 'bg-yellow-500' },
  realizations: { label: 'Realizations', color: 'bg-pink-500' },
} as const

export type BucketKey = keyof typeof BUCKETS

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (client) return client
  
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  
  if (!url || !key) {
    throw new Error('Missing Supabase env vars')
  }
  
  client = createClient(url, key)
  return client
}
