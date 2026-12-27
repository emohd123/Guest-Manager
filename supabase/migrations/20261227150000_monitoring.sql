begin;

-- Numbers behind the limits and the payment checks. No customer details.
create or replace function public.monitor_numbers()
returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
  with recent as (
    select status::text as status, payment_method, metadata, created_at, updated_at from public.orders
    where created_at >= least(date_trunc('month', now()), now() - interval '14 days')
  )
  select jsonb_build_object(
    'databaseBytes', pg_database_size(current_database()),
    'storageBytes', (select coalesce(sum((metadata->>'size')::numeric), 0) from storage.objects),
    'connections', (select count(*) from pg_stat_activity where datname = current_database()),
    'maxConnections', current_setting('max_connections')::int,
    'monthlyUsers', (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days'),
    'emailsToday', (select count(*) from public.sent_emails where created_at >= date_trunc('day', now())),
    'emailsFailed', (select count(*) from public.sent_emails f where f.state = 'Failed' and f.created_at >= now() - interval '24 hours'
        -- Sending it again later settles it.
        and not exists (select 1 from public.sent_emails s where s.event_id = f.event_id and s.email_address = f.email_address and s.state <> 'Failed' and s.created_at > f.created_at)),
    'emailsBounced', (select count(*) from public.sent_emails where state = 'Bounced' and created_at >= now() - interval '24 hours'),
    'benefitStartsMonth', (select count(*) from recent where payment_method = 'benefit' and created_at >= date_trunc('month', now())),
    'paidNoTicket', (select count(*) from recent where status not in ('completed', 'refunded') and updated_at < now() - interval '2 minutes' and (
        metadata->'mpgs'->>'status' = 'CAPTURED' or metadata->'benefit'->>'result' = 'CAPTURED'
        or metadata->'mpgs'->>'needsReview' is not null or metadata->'benefit'->>'needsReview' is not null)),
    'benefitStarted', (select count(*) from recent where payment_method = 'benefit' and created_at >= now() - interval '1 hour' and metadata->'benefit'->>'paymentId' is not null),
    'benefitNotStarted', (select count(*) from recent where payment_method = 'benefit' and created_at >= now() - interval '1 hour' and metadata->'benefit'->>'paymentId' is null and metadata->'benefit'->>'failureReason' is not null),
    'cardStarted', (select count(*) from recent where payment_method = 'mpgs' and created_at >= now() - interval '1 hour' and metadata->'mpgs'->>'sessionId' is not null),
    'cardNotStarted', (select count(*) from recent where payment_method = 'mpgs' and created_at >= now() - interval '1 hour' and metadata->'mpgs'->>'sessionId' is null and metadata->'mpgs'->>'failureReason' is not null)
  );
$$;

revoke execute on function public.monitor_numbers() from public, anon, authenticated;
grant execute on function public.monitor_numbers() to service_role;

commit;
