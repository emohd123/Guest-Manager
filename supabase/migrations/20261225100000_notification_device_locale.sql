-- App language of each phone, so push notifications arrive in Arabic or English.
alter table public.notification_devices
  add column if not exists locale text check (locale in ('en', 'ar'));
