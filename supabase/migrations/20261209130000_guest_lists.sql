-- Guest lists for private events.
-- Hosts (granted by an admin) create a guest list; anyone can add their name
-- and phone until it closes or is full. All access goes through server routes
-- using the service role, so the tables are closed to anon/authenticated.

create table if not exists public.guest_list_hosts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.guest_lists (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users(id) on delete cascade,
  share_code varchar(16) not null unique,
  title varchar(160) not null,
  description text not null default '',
  benefit varchar(240) not null default '',
  venue varchar(160) not null default '',
  image_url text,
  starts_at timestamptz,
  closes_at timestamptz not null,
  max_guests integer not null check (max_guests > 0 and max_guests <= 10000),
  max_per_person integer not null default 5 check (max_per_person > 0 and max_per_person <= 50),
  status varchar(16) not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guest_lists_host_idx on public.guest_lists (host_id, created_at desc);
create index if not exists guest_lists_open_idx on public.guest_lists (status, closes_at);

create table if not exists public.guest_list_entries (
  id uuid primary key default gen_random_uuid(),
  guest_list_id uuid not null references public.guest_lists(id) on delete cascade,
  added_by uuid not null references auth.users(id) on delete cascade,
  name varchar(120) not null,
  phone varchar(40) not null,
  phone_key varchar(20) not null,
  created_at timestamptz not null default now(),
  unique (guest_list_id, phone_key)
);
create index if not exists guest_list_entries_list_idx on public.guest_list_entries (guest_list_id, created_at);
create index if not exists guest_list_entries_added_by_idx on public.guest_list_entries (added_by, guest_list_id);

alter table public.guest_list_hosts enable row level security;
alter table public.guest_lists enable row level security;
alter table public.guest_list_entries enable row level security;
revoke all on public.guest_list_hosts, public.guest_lists, public.guest_list_entries from anon, authenticated;

-- Adds one or more people for a signed-in account, all or nothing, so the
-- max number and the per-person limit can never be exceeded.
-- p_people: [{"name": "...", "phone": "...", "phone_key": "..."}]
create or replace function public.guest_list_register(p_list uuid, p_user uuid, p_people jsonb)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  l public.guest_lists;
  taken integer;
  mine integer;
  wanted integer := jsonb_array_length(p_people);
  dup text;
begin
  select * into l from public.guest_lists where id = p_list for update;
  if not found then return json_build_object('error', 'not_found'); end if;
  if l.status <> 'open' or l.closes_at <= now() then return json_build_object('error', 'closed'); end if;
  if wanted < 1 then return json_build_object('error', 'empty'); end if;

  select p->>'phone' into dup
  from jsonb_array_elements(p_people) p
  where exists (select 1 from public.guest_list_entries e where e.guest_list_id = p_list and e.phone_key = p->>'phone_key')
  limit 1;
  if dup is not null then return json_build_object('error', 'duplicate', 'phone', dup); end if;
  if (select count(distinct p->>'phone_key') from jsonb_array_elements(p_people) p) < wanted then
    return json_build_object('error', 'duplicate_in_request');
  end if;

  select count(*) into mine from public.guest_list_entries where guest_list_id = p_list and added_by = p_user;
  if mine + wanted > l.max_per_person then
    return json_build_object('error', 'per_person', 'left', greatest(l.max_per_person - mine, 0));
  end if;
  select count(*) into taken from public.guest_list_entries where guest_list_id = p_list;
  if taken + wanted > l.max_guests then
    return json_build_object('error', 'full', 'left', greatest(l.max_guests - taken, 0));
  end if;

  insert into public.guest_list_entries (guest_list_id, added_by, name, phone, phone_key)
  select p_list, p_user, p->>'name', p->>'phone', p->>'phone_key' from jsonb_array_elements(p_people) p;
  return json_build_object('ok', true, 'added', wanted);
end;
$$;
revoke execute on function public.guest_list_register(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guest_list_register(uuid, uuid, jsonb) to service_role;
