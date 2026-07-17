create extension if not exists "pgcrypto";

create table if not exists public.short_links (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  target_url text not null,
  title text,
  tag text,
  clicks integer default 0,
  active boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists short_links_slug_idx on public.short_links (slug);
create index if not exists short_links_created_at_idx on public.short_links (created_at desc);

