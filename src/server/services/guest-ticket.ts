import crypto from "crypto";

export type TicketRow = {
  id: string;
  company_id: string;
  event_id: string;
  ticket_type_id: string;
  order_id: string | null;
  guest_id: string | null;
  contact_id: string | null;
  barcode: string;
  barcode_type: string | null;
  barcode_url: string | null;
  pdf_url: string | null;
  wallet_url: string | null;
  status: "valid" | "voided" | "expired" | "used" | null;
  attendee_name: string | null;
  attendee_email: string | null;
  checked_in: boolean | null;
  checked_in_at: string | null;
  checked_in_by: string | null;
  metadata: unknown;
  created_at: string;
  updated_at: string;
};

export type TicketTypeRow = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: string | null;
  status: string | null;
  created_at: string;
};

type GuestRecord = { id: string; event_id: string; company_id: string; first_name: string | null; last_name: string | null; email: string | null };

/** The guest's ticket, created when staff added or imported the guest without one. */
export async function ensureGuestTicket(supabase: { from: (table: string) => any }, guest: GuestRecord): Promise<{ ticket: TicketRow; ticketType: TicketTypeRow | null }> {
  const { data: existingTicketRows, error: existingTicketError } =
    await supabase
      .from("tickets")
      .select("*")
      .eq("guest_id", guest.id)
      .eq("event_id", guest.event_id)
      .eq("company_id", guest.company_id)
      .order("created_at", { ascending: false })
      .limit(1);

  if (existingTicketError) throw new Error(existingTicketError.message);

  let ticketData =
    (existingTicketRows?.[0] as TicketRow | undefined) ?? null;
  let ticketTypeData: TicketTypeRow | null = null;

  if (ticketData?.ticket_type_id) {
    const { data: ticketType, error: ticketTypeError } = await supabase
      .from("ticket_types")
      .select("id,name,description,price,currency,status,created_at")
      .eq("id", ticketData.ticket_type_id)
      .maybeSingle();
    if (ticketTypeError) throw new Error(ticketTypeError.message);
    ticketTypeData = (ticketType as TicketTypeRow | null) ?? null;
  }

  if (!ticketData) {
    const { data: activeTicketTypes, error: activeTicketTypesError } =
      await supabase
        .from("ticket_types")
        .select("id,name,description,price,currency,status,created_at")
        .eq("event_id", guest.event_id)
        .eq("company_id", guest.company_id)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1);
    if (activeTicketTypesError)
      throw new Error(activeTicketTypesError.message);

    ticketTypeData =
      (activeTicketTypes?.[0] as TicketTypeRow | undefined) ?? null;

    if (!ticketTypeData) {
      const { data: anyTicketTypes, error: anyTicketTypesError } =
        await supabase
          .from("ticket_types")
          .select("id,name,description,price,currency,status,created_at")
          .eq("event_id", guest.event_id)
          .eq("company_id", guest.company_id)
          .order("created_at", { ascending: false })
          .limit(1);
      if (anyTicketTypesError) throw new Error(anyTicketTypesError.message);
      ticketTypeData =
        (anyTicketTypes?.[0] as TicketTypeRow | undefined) ?? null;
    }

    if (!ticketTypeData) {
      const { data: createdTicketType, error: createTicketTypeError } =
        await supabase
          .from("ticket_types")
          .insert({
            event_id: guest.event_id,
            company_id: guest.company_id,
            name: "General Admission",
            description: "Auto-created for guest ticket delivery",
            price: 0,
            currency: "BHD",
            status: "active",
          })
          .select("id,name,description,price,currency,status,created_at")
          .single();

      if (createTicketTypeError)
        throw new Error(createTicketTypeError.message);
      ticketTypeData = createdTicketType as TicketTypeRow;
    }

    const barcode = `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    const attendeeName =
      `${guest.first_name ?? ""} ${guest.last_name ?? ""}`.trim() ||
      "Guest";

    const { data: createdTicket, error: createTicketError } =
      await supabase
        .from("tickets")
        .insert({
          company_id: guest.company_id,
          event_id: guest.event_id,
          ticket_type_id: ticketTypeData.id,
          guest_id: guest.id,
          barcode,
          attendee_name: attendeeName,
          attendee_email: guest.email,
          status: "valid",
        })
        .select("*")
        .single();

    if (createTicketError) throw new Error(createTicketError.message);
    ticketData = createdTicket as TicketRow;
  }

  if (!ticketData) throw new Error("Failed to create or find ticket for guest.");
  return { ticket: ticketData, ticketType: ticketTypeData };
}
