"use client";

import { Send } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { Switch } from "@/components/ui/switch";

/** Organizer switch: can guests send their tickets to someone else? */
export function TicketTransfersSetting({ eventId }: { eventId: string }) {
  const { data: event } = trpc.events.get.useQuery({ id: eventId });
  const settings = event?.settings && typeof event.settings === "object" ? (event.settings as Record<string, any>) : {};
  const saved = settings.ticketTransfers?.enabled !== false;
  const utils = trpc.useUtils();
  const save = trpc.events.setTicketTransfers.useMutation({
    onSuccess: (result) => {
      toast.success(result.enabled ? "Guests can now transfer tickets" : "Ticket transfers are turned off");
      utils.events.get.setData({ id: eventId }, (old) => old ? { ...old, settings: { ...(old.settings && typeof old.settings === "object" ? old.settings : {}), ticketTransfers: { enabled: result.enabled } } } : old);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return (
    <div className="flex items-start gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Send className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-base font-black text-white">Ticket transfers</p>
        <p className="mt-1 text-sm text-white/60">
          Guests can send a ticket to someone else by email from My Tickets. When the other person accepts, they get a new QR code and the old one stops working. Checked-in tickets can&apos;t be transferred.
        </p>
      </div>
      <Switch
        checked={save.isPending ? save.variables?.enabled ?? saved : saved}
        disabled={!event || save.isPending}
        aria-label="Allow ticket transfers"
        onCheckedChange={(value) => {
          save.mutate({ id: eventId, enabled: value });
        }}
      />
    </div>
  );
}
