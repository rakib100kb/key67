create extension if not exists pgcrypto;

create table if not exists public.analyzer_settings (
  id uuid primary key default gen_random_uuid(),
  owner_access_code_id uuid null references public.access_codes(id) on delete set null,
  owner_role text not null default 'owner' check (owner_role in ('owner','member')),
  proxy_mode text not null default 'vault',
  manual_proxy text,
  country_proxy_vault text,
  country_mode text not null default 'single',
  single_country text not null default 'US',
  selected_countries text[] not null default array['US'],
  test_mode text not null default 'Browser Render',
  attempts integer not null default 5,
  missing_proxy_behavior text not null default 'direct',
  delay_between_attempts integer not null default 2,
  wait_after_page_load integer not null default 3,
  cta_click_delay integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists analyzer_settings_member_owner_idx
  on public.analyzer_settings(owner_access_code_id)
  where owner_role = 'member';

create unique index if not exists analyzer_settings_owner_singleton_idx
  on public.analyzer_settings(owner_role)
  where owner_role = 'owner';

create index if not exists analyzer_settings_owner_access_code_id_idx
  on public.analyzer_settings(owner_access_code_id);

alter table public.analyzer_settings enable row level security;
