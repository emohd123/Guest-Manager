-- Ticket transfers: a guest sends one of their tickets to another person by
-- email. The receiver accepts or declines from My Tickets. On accept the old
-- ticket is voided (its QR stops working) and a new ticket with a new number
-- is issued to the receiver. Only the server (service role) reads or writes
-- this table, so RLS is on with no policies.
CREATE TABLE IF NOT EXISTS public.ticket_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  order_id uuid,
  ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  new_ticket_id uuid REFERENCES public.tickets(id) ON DELETE SET NULL,
  from_email varchar(255) NOT NULL,
  from_name varchar(255),
  to_email varchar(255) NOT NULL,
  to_name varchar(255),
  status varchar(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  expires_at timestamptz NOT NULL,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- At most one open transfer per ticket.
CREATE UNIQUE INDEX IF NOT EXISTS ticket_transfers_one_pending_per_ticket
  ON public.ticket_transfers (ticket_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS ticket_transfers_to_email_idx
  ON public.ticket_transfers (lower(to_email), status);
CREATE INDEX IF NOT EXISTS ticket_transfers_from_email_idx
  ON public.ticket_transfers (lower(from_email), status);
CREATE INDEX IF NOT EXISTS ticket_transfers_order_idx
  ON public.ticket_transfers (order_id) WHERE order_id IS NOT NULL;

ALTER TABLE public.ticket_transfers ENABLE ROW LEVEL SECURITY;
