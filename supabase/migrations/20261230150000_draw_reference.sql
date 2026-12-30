-- A number for every draw entry, also for those already there. The app shows it
-- as a reference such as IT-482913 (see drawReference in src/server/draws.ts).
alter table public.draw_entries add column if not exists number integer generated always as identity;
create unique index if not exists draw_entries_number_idx on public.draw_entries (number);
