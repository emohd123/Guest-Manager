-- Guest lists: separate limits for ladies and men (empty = unlimited),
-- and the place's Instagram page and Google Maps link.

alter table public.guest_lists alter column max_guests drop not null;
alter table public.guest_lists drop constraint if exists guest_lists_max_guests_check;
alter table public.guest_lists add constraint guest_lists_max_guests_check check (max_guests is null or (max_guests > 0 and max_guests <= 20000));

alter table public.guest_lists add column if not exists max_female integer;
alter table public.guest_lists add column if not exists max_male integer;
alter table public.guest_lists drop constraint if exists guest_lists_max_female_check;
alter table public.guest_lists add constraint guest_lists_max_female_check check (max_female is null or (max_female >= 0 and max_female <= 10000));
alter table public.guest_lists drop constraint if exists guest_lists_max_male_check;
alter table public.guest_lists add constraint guest_lists_max_male_check check (max_male is null or (max_male >= 0 and max_male <= 10000));

alter table public.guest_lists add column if not exists venue_instagram varchar(300) not null default '';
alter table public.guest_lists add column if not exists venue_map_url varchar(600) not null default '';

-- Adds one or more people for a signed-in account, all or nothing, so no
-- limit (total, ladies, men, per person) can ever be exceeded.
-- p_people: [{"name": "...", "phone": "...", "phone_key": "...", "gender": "male"|"female"}]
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
  wanted_female integer;
  wanted_male integer;
  dup text;
begin
  select * into l from public.guest_lists where id = p_list for update;
  if not found then return json_build_object('error', 'not_found'); end if;
  if l.status <> 'open' or l.closes_at <= now() then return json_build_object('error', 'closed'); end if;
  if wanted < 1 then return json_build_object('error', 'empty'); end if;
  if exists (select 1 from jsonb_array_elements(p_people) p where coalesce(p->>'gender', '') not in ('male', 'female')) then
    return json_build_object('error', 'gender');
  end if;
  if l.audience = 'female' and exists (select 1 from jsonb_array_elements(p_people) p where p->>'gender' = 'male') then
    return json_build_object('error', 'ladies_only');
  end if;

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

  select count(*) filter (where p->>'gender' = 'female'), count(*) filter (where p->>'gender' = 'male')
    into wanted_female, wanted_male from jsonb_array_elements(p_people) p;
  if l.max_female is not null and wanted_female > 0 then
    select count(*) into taken from public.guest_list_entries where guest_list_id = p_list and gender = 'female';
    if taken + wanted_female > l.max_female then
      return json_build_object('error', 'full_female', 'left', greatest(l.max_female - taken, 0));
    end if;
  end if;
  if l.max_male is not null and wanted_male > 0 then
    select count(*) into taken from public.guest_list_entries where guest_list_id = p_list and gender = 'male';
    if taken + wanted_male > l.max_male then
      return json_build_object('error', 'full_male', 'left', greatest(l.max_male - taken, 0));
    end if;
  end if;
  if l.max_guests is not null then
    select count(*) into taken from public.guest_list_entries where guest_list_id = p_list;
    if taken + wanted > l.max_guests then
      return json_build_object('error', 'full', 'left', greatest(l.max_guests - taken, 0));
    end if;
  end if;

  insert into public.guest_list_entries (guest_list_id, added_by, name, phone, phone_key, gender)
  select p_list, p_user, p->>'name', p->>'phone', p->>'phone_key', p->>'gender' from jsonb_array_elements(p_people) p;
  return json_build_object('ok', true, 'added', wanted);
end;
$$;
revoke execute on function public.guest_list_register(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guest_list_register(uuid, uuid, jsonb) to service_role;
