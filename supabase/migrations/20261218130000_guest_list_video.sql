-- Guest lists: optional video next to the picture (file in the "events" bucket).
alter table public.guest_lists add column if not exists video_url text;
