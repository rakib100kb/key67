alter table public.twofa_vault_entries
alter column totp_secret drop not null;
