-- ============================================================
-- IELTS Academy — Skema Database & Row Level Security (Supabase)
-- Jalankan script ini di Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Tabel utama penyimpanan progres pengguna
create table if not exists public.user_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Index tambahan untuk kebutuhan query berdasarkan waktu pembaruan
create index if not exists idx_user_progress_updated_at
  on public.user_progress (updated_at desc);

-- 2. Fungsi & trigger otomatis untuk memperbarui kolom updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_progress_updated_at on public.user_progress;
create trigger trg_user_progress_updated_at
  before update on public.user_progress
  for each row
  execute function public.handle_updated_at();

-- 3. Aktifkan Row Level Security (RLS)
alter table public.user_progress enable row level security;

-- 4. Policy RLS: pengguna hanya boleh mengakses datanya sendiri
drop policy if exists "Users can view own progress" on public.user_progress;
create policy "Users can view own progress"
  on public.user_progress
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own progress" on public.user_progress;
create policy "Users can insert own progress"
  on public.user_progress
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own progress" on public.user_progress;
create policy "Users can update own progress"
  on public.user_progress
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own progress" on public.user_progress;
create policy "Users can delete own progress"
  on public.user_progress
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Catatan opsional untuk Auth -> URL Configuration di Dashboard Supabase:
--    Tambahkan ke Redirect URLs:
--      - https://galangramaasyari-wq.github.io/latihan-ielts/
--      - http://localhost:8000/
--      - http://127.0.0.1:8000/
