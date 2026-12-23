-- The website and the app read and write through the website's server. The
-- browser itself only needs: its own account row, the artist library (full
-- dashboard accounts) and uploads to the "events" folder (dashboard accounts).
-- Everything else is closed twice: no permission and no policy.
-- Run this AFTER the website version that comes with it is live.

begin;

-- 1. Shared counter for "too many attempts" limits.
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 0,
  resets_at timestamptz not null
);
create index if not exists rate_limits_resets_at_idx on public.rate_limits (resets_at);
alter table public.rate_limits enable row level security;

create or replace function public.take_rate_limit(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  used integer;
begin
  -- Old counters are cleaned up now and then, a few at a time.
  if random() < 0.01 then
    delete from public.rate_limits where key in (
      select key from public.rate_limits where resets_at < now() limit 500 for update skip locked
    );
  end if;
  insert into public.rate_limits as r (key, count, resets_at)
  values (left(p_key, 200), 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update set
    count = case when r.resets_at <= now() then 1 else r.count + 1 end,
    resets_at = case when r.resets_at <= now() then excluded.resets_at else r.resets_at end
  returning r.count into used;
  return used <= p_max;
end;
$$;

-- 2. Visitors and signed-in people get no direct table access by default.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
grant execute on all functions in schema public to service_role;
grant select, insert, update, delete on public.rate_limits to service_role;

grant select on public.users to authenticated;
grant select, insert, update, delete on public.artists to authenticated;

-- 3. These rules let dashboard accounts read every event of the company,
-- also events of other organizers, and let anyone read all event details.
-- The server checks each event itself, so they are not needed.
-- Only the "own account row" rule stays; the artist rules are made again below.
do $$
declare
  rule record;
begin
  for rule in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and not (tablename = 'users' and policyname = 'Users can view their own application record')
  loop
    execute format('drop policy %I on public.%I', rule.policyname, rule.tablename);
  end loop;
end;
$$;

-- 4. The artist library is for full dashboard accounts only, not for every
-- account whose (default) role says "owner".
alter table public.users alter column role set default 'staff';

create policy "Dashboard users view shared artists" on public.artists for select to authenticated
using (exists (select 1 from public.users u where u.id = (select auth.uid()) and u.company_id is not null and u.dashboard_access = 'full'));

create policy "Company users create artists" on public.artists for insert to authenticated
with check (exists (select 1 from public.users u where u.id = (select auth.uid()) and u.company_id = artists.company_id and u.dashboard_access = 'full'));

create policy "Dashboard users update shared artists" on public.artists for update to authenticated
using (exists (select 1 from public.users u where u.id = (select auth.uid()) and u.company_id is not null and u.dashboard_access = 'full'))
with check (exists (select 1 from public.users u where u.id = (select auth.uid()) and u.company_id is not null and u.dashboard_access = 'full'));

create policy "Dashboard users delete shared artists" on public.artists for delete to authenticated
using (exists (select 1 from public.users u where u.id = (select auth.uid()) and u.company_id is not null and u.dashboard_access = 'full'));

-- 5. Uploads: dashboard accounts only, into the dashboard's own folders, and
-- only pictures, videos and documents.
drop policy if exists "Authenticated users upload event media" on storage.objects;
drop policy if exists "Dashboard users upload event media" on storage.objects;
create policy "Dashboard users upload event media" on storage.objects for insert to authenticated
with check (
  bucket_id = 'events'
  and (storage.foldername(name))[1] in ('event-images', 'event-media', 'event-videos', 'artists', 'agendas', 'seating-plans')
  and exists (
    select 1 from public.users u
    where u.id = (select auth.uid()) and u.company_id is not null and u.dashboard_access in ('limited', 'full')
  )
);

update storage.buckets
set file_size_limit = 104857600,
    allowed_mime_types = array[
      'image/*', 'video/*', 'application/pdf',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
where id = 'events';

commit;
