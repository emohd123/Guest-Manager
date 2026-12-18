-- Guest lists: optional "By ..." name (promoter or host) shown on the card.
alter table public.guest_lists add column if not exists by_name varchar(80) not null default '';
