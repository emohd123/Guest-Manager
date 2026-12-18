-- Guest lists: hosts choose "open" (anyone signed in can join) or "code"
-- (guests must enter the host's access code to see and join the list).

alter table public.guest_lists add column if not exists access_mode varchar(10) not null default 'open';
alter table public.guest_lists drop constraint if exists guest_lists_access_mode_check;
alter table public.guest_lists add constraint guest_lists_access_mode_check check (access_mode in ('open', 'code'));
alter table public.guest_lists add column if not exists access_code varchar(32) not null default '';
