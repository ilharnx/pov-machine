-- POV Machine Database Schema
-- Run this in Supabase SQL Editor

-- Entries table (voice memos)
create table if not exists entries (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  audio_url text not null,
  duration_seconds integer default 0,
  transcript text,
  core_insight text,
  buckets text[] default '{}',
  processed boolean default false,
  metadata jsonb default '{}'
);

-- Syntheses table (AI-generated insights)
create table if not exists syntheses (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  day_number integer not null,
  prompt_type text not null,
  content text not null,
  entry_count integer default 0
);

-- Enable RLS
alter table entries enable row level security;
alter table syntheses enable row level security;

-- Allow all operations for now (single user app)
create policy "Allow all entries" on entries for all using (true);
create policy "Allow all syntheses" on syntheses for all using (true);

-- Storage: Create bucket called "audio" and make it public
