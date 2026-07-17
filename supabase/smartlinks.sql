create extension if not exists "pgcrypto";

create table if not exists public.smartlinks (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text,
  fallback_url text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.smartlink_offers (
  id uuid primary key default gen_random_uuid(),
  smartlink_id uuid not null references public.smartlinks(id) on delete cascade,
  offer_url text not null,
  country_code text not null,
  device_type text not null check (device_type in ('any','wap','web')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists smartlinks_slug_idx on public.smartlinks (slug);
create index if not exists smartlinks_created_at_idx on public.smartlinks (created_at desc);
create index if not exists smartlink_offers_smartlink_id_idx on public.smartlink_offers (smartlink_id);
create index if not exists smartlink_offers_match_idx
  on public.smartlink_offers (smartlink_id, country_code, device_type, active);

