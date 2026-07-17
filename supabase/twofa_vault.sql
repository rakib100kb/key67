create extension if not exists pgcrypto;

create table if not exists public.twofa_vault_entries (
  id uuid primary key default gen_random_uuid(),
  owner_access_code_id uuid null references public.access_codes(id) on delete set null,
  owner_role text not null default 'owner' check (owner_role in ('owner','member')),
  account_name text not null,
  network_name text not null,
  login_username text not null,
  totp_secret text null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.twofa_vault_entries
  add column if not exists network_link text,
  add column if not exists login_password text;

create index if not exists twofa_vault_entries_owner_access_code_id_idx
  on public.twofa_vault_entries(owner_access_code_id);

create index if not exists twofa_vault_entries_created_at_idx
  on public.twofa_vault_entries(created_at desc);

create index if not exists twofa_vault_entries_network_name_idx
  on public.twofa_vault_entries(network_name);

alter table public.twofa_vault_entries enable row level security;
