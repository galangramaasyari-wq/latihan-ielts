-- ============================================================
-- IELTS Academy — Skema Database v2 (Ternormalisasi / Opsional)
-- Aman dijalankan berdampingan dengan tabel public.user_progress
-- Jalankan di Supabase Dashboard -> SQL Editor saat siap
-- mengembangkan fitur leaderboard, analitik, atau review tutor.
-- ============================================================

-- 1. Tabel profil publik/ringkas pengguna
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Pelajar IELTS',
  track text not null default 'Academic' check (track in ('Academic', 'General Training')),
  target_band numeric(2,1) not null default 7.0 check (target_band >= 1.0 and target_band <= 9.0),
  current_level integer not null default 1 check (current_level >= 0 and current_level <= 6),
  daily_minutes integer not null default 30 check (daily_minutes >= 5 and daily_minutes <= 480),
  xp integer not null default 0 check (xp >= 0),
  streak integer not null default 0 check (streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.handle_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Riwayat hasil Mock Test (untuk grafik perkembangan & leaderboard)
create table if not exists public.mock_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  package_id text not null,
  track text not null default 'Academic',
  listening_band numeric(2,1),
  reading_band numeric(2,1),
  writing_band numeric(2,1),
  speaking_band numeric(2,1),
  estimated_band numeric(2,1) not null check (estimated_band >= 0 and estimated_band <= 9.0),
  raw_payload jsonb not null default '{}'::jsonb,
  completed_at timestamptz not null default now()
);

create index if not exists idx_mock_results_user_completed
  on public.mock_results (user_id, completed_at desc);

alter table public.mock_results enable row level security;

drop policy if exists "Users can view own mock results" on public.mock_results;
create policy "Users can view own mock results"
  on public.mock_results
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own mock results" on public.mock_results;
create policy "Users can insert own mock results"
  on public.mock_results
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own mock results" on public.mock_results;
create policy "Users can delete own mock results"
  on public.mock_results
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 3. Submisi esai Writing (siap untuk review AI / tutor)
create table if not exists public.writing_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null,
  task_type text not null default 'Task 2',
  content text not null,
  word_count integer not null default 0 check (word_count >= 0),
  ai_feedback text,
  estimated_band numeric(2,1),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_writing_submissions_user_task
  on public.writing_submissions (user_id, task_id, submitted_at desc);

drop trigger if exists trg_writing_submissions_updated_at on public.writing_submissions;
create trigger trg_writing_submissions_updated_at
  before update on public.writing_submissions
  for each row
  execute function public.handle_updated_at();

alter table public.writing_submissions enable row level security;

drop policy if exists "Users can view own writing submissions" on public.writing_submissions;
create policy "Users can view own writing submissions"
  on public.writing_submissions
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own writing submissions" on public.writing_submissions;
create policy "Users can insert own writing submissions"
  on public.writing_submissions
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own writing submissions" on public.writing_submissions;
create policy "Users can update own writing submissions"
  on public.writing_submissions
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own writing submissions" on public.writing_submissions;
create policy "Users can delete own writing submissions"
  on public.writing_submissions
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Backfill awal profil dari tabel user_progress (aman dijalankan ulang)
insert into public.profiles (
  user_id,
  display_name,
  track,
  target_band,
  current_level,
  daily_minutes,
  xp,
  streak,
  best_streak
)
select
  up.user_id,
  coalesce(nullif(up.state->'profile'->>'displayName', ''), 'Pelajar IELTS'),
  case
    when up.state->'profile'->>'track' = 'General Training' then 'General Training'
    else 'Academic'
  end,
  coalesce((up.state->'profile'->>'targetBand')::numeric(2,1), 7.0),
  least(6, greatest(0, coalesce((up.state->'profile'->>'currentLevel')::int, 1))),
  least(480, greatest(5, coalesce((up.state->'profile'->>'dailyMinutes')::int, 30))),
  greatest(0, coalesce((up.state->'gamification'->>'xp')::int, 0)),
  greatest(0, coalesce((up.state->'gamification'->>'streak')::int, 0)),
  greatest(0, coalesce((up.state->'gamification'->>'bestStreak')::int, 0))
from public.user_progress up
on conflict (user_id) do nothing;

-- 5. View leaderboard XP (aman: hanya menampilkan nama panggilan, XP, streak, tanpa email)
create or replace view public.xp_leaderboard
with (security_invoker = false) as
select
  display_name,
  track,
  target_band,
  xp,
  streak,
  best_streak
from public.profiles
order by xp desc, best_streak desc
limit 50;

grant select on public.xp_leaderboard to authenticated;
