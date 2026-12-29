-- Ticket draws: people enter in the app with their account. One entry per
-- account and per mobile number. draw_id is the id of the What's on event.
-- Only the server (service role) reads or writes this table, so RLS is on
-- with no policies. Deleting an account deletes its entries.
create table if not exists public.draw_entries (
  id uuid primary key default gen_random_uuid(),
  draw_id varchar(80) not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  email varchar(255) not null default '',
  name varchar(120) not null,
  phone varchar(24) not null,
  instagram varchar(30) not null,
  -- Friends tagged on Instagram, typed in by staff. Each one is a chance to win.
  tags integer not null default 1 check (tags between 1 and 999),
  won_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists draw_entries_one_per_account on public.draw_entries (draw_id, user_id);
create unique index if not exists draw_entries_one_per_phone on public.draw_entries (draw_id, phone);
create index if not exists draw_entries_user_idx on public.draw_entries (user_id);
alter table public.draw_entries enable row level security;
revoke all on public.draw_entries from anon, authenticated;
grant select, insert, update, delete on public.draw_entries to service_role;
