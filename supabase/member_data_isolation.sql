alter table public.short_links
  add column if not exists owner_access_code_id uuid references public.access_codes(id) on delete set null,
  add column if not exists owner_role text not null default 'owner' check (owner_role in ('owner','member'));

alter table public.smartlinks
  add column if not exists owner_access_code_id uuid references public.access_codes(id) on delete set null,
  add column if not exists owner_role text not null default 'owner' check (owner_role in ('owner','member'));

update public.short_links
set owner_role = 'owner',
    owner_access_code_id = null
where owner_access_code_id is null;

update public.smartlinks
set owner_role = 'owner',
    owner_access_code_id = null
where owner_access_code_id is null;

create index if not exists short_links_owner_access_code_id_idx
  on public.short_links(owner_access_code_id);

create index if not exists smartlinks_owner_access_code_id_idx
  on public.smartlinks(owner_access_code_id);

