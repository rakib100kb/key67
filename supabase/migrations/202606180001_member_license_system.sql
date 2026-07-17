create extension if not exists pgcrypto;

create table if not exists public.access_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  role text not null default 'member' check (role in ('member', 'owner')),
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'expired', 'disabled')),
  allowed_tools text[] not null default '{}',
  created_at timestamptz not null default now(),
  created_by text
);

create table if not exists public.member_sessions (
  id uuid primary key default gen_random_uuid(),
  access_code_id uuid not null references public.access_codes(id) on delete cascade,
  member_name text,
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  expires_at timestamptz not null,
  device_fingerprint text not null
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  access_code_id uuid references public.access_codes(id) on delete set null,
  tool_name text not null,
  action text not null,
  created_at timestamptz not null default now()
);

create index if not exists access_codes_code_idx on public.access_codes (code);
create index if not exists access_codes_status_idx on public.access_codes (status);
create index if not exists access_codes_expires_at_idx on public.access_codes (expires_at);
create index if not exists member_sessions_access_code_id_idx on public.member_sessions (access_code_id);
create index if not exists member_sessions_last_active_at_idx on public.member_sessions (last_active_at);
create index if not exists activity_logs_access_code_id_idx on public.activity_logs (access_code_id);
create index if not exists activity_logs_created_at_idx on public.activity_logs (created_at desc);

alter table public.access_codes enable row level security;
alter table public.member_sessions enable row level security;
alter table public.activity_logs enable row level security;

-- This app uses only the public anon key. License reads/writes are routed
-- through protected Next.js API routes; do not expose a service_role key.
drop policy if exists "toolkit anon read access codes" on public.access_codes;
drop policy if exists "toolkit anon insert access codes" on public.access_codes;
drop policy if exists "toolkit anon update access codes" on public.access_codes;
drop policy if exists "toolkit anon delete access codes" on public.access_codes;
drop policy if exists "toolkit anon manage member sessions" on public.member_sessions;
drop policy if exists "toolkit anon manage activity logs" on public.activity_logs;

create policy "toolkit anon read access codes"
  on public.access_codes for select
  to anon
  using (true);

create policy "toolkit anon insert access codes"
  on public.access_codes for insert
  to anon
  with check (true);

create policy "toolkit anon update access codes"
  on public.access_codes for update
  to anon
  using (true)
  with check (true);

create policy "toolkit anon delete access codes"
  on public.access_codes for delete
  to anon
  using (true);

create policy "toolkit anon manage member sessions"
  on public.member_sessions for all
  to anon
  using (true)
  with check (true);

create policy "toolkit anon manage activity logs"
  on public.activity_logs for all
  to anon
  using (true)
  with check (true);
