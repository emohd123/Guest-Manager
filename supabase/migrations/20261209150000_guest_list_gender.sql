-- Guest lists: male/female on every name, and "Ladies only" or "Mixed" lists.

alter table public.guest_lists add column if not exists audience varchar(8) not null default 'mixed';
alter table public.guest_lists drop constraint if exists guest_lists_audience_check;
alter table public.guest_lists add constraint guest_lists_audience_check check (audience in ('mixed', 'female'));

alter table public.guest_list_entries add column if not exists gender varchar(8);
alter table public.guest_list_entries drop constraint if exists guest_list_entries_gender_check;
alter table public.guest_list_entries add constraint guest_list_entries_gender_check check (gender is null or gender in ('male', 'female'));

-- Adds one or more people for a signed-in account, all or nothing, so the
-- max number and the per-person limit can never be exceeded.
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
  select count(*) into taken from public.guest_list_entries where guest_list_id = p_list;
  if taken + wanted > l.max_guests then
    return json_build_object('error', 'full', 'left', greatest(l.max_guests - taken, 0));
  end if;

  insert into public.guest_list_entries (guest_list_id, added_by, name, phone, phone_key, gender)
  select p_list, p_user, p->>'name', p->>'phone', p->>'phone_key', p->>'gender' from jsonb_array_elements(p_people) p;
  return json_build_object('ok', true, 'added', wanted);
end;
$$;
revoke execute on function public.guest_list_register(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guest_list_register(uuid, uuid, jsonb) to service_role;
