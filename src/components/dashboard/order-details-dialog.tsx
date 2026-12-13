"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { toast } from "sonner";
import { Ban, Mail, RotateCcw, Ticket } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { parseDbTimestamp } from "@/lib/timezones";
import { formatAmount } from "@/lib/marketplace";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function paymentMethodLabel(method: string | null | undefined) {
  switch (method) {
    case "benefit":
      return "BENEFIT debit card";
    case "mpgs":
      return "Visa / Mastercard";
    case "stripe":
    case "card":
      return "Card";
    case "free":
      return "Free ticket";
    case null:
    case undefined:
    case "":
      return "Added by organizer";
    default:
      return method;
  }
}

export function orderStatusClass(status: string | null | undefined) {
  return status === "completed"
    ? "bg-green-500/15 text-green-600 dark:text-green-400"
    : status === "pending" || status === "cart"
      ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
      : "bg-red-500/15 text-red-600 dark:text-red-400";
}

export function orderStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "completed":
      return "Paid";
    case "pending":
      return "Waiting for payment";
    case "cart":
      return "Not finished";
    case "cancelled":
      return "Cancelled";
    case "refunded":
      return "Refunded";
    default:
      return status ?? "Unknown";
  }
}

type ConfirmAction = "cancelled" | "refunded" | null;

export function OrderDetailsDialog({
  orderId,
  onOpenChange,
}: {
  orderId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const utils = trpc.useUtils();
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [sending, setSending] = useState(false);
  const { data: order, isLoading } = trpc.orders.get.useQuery(
    { id: orderId ?? "" },
    { enabled: Boolean(orderId) }
  );
  const { data: event } = trpc.events.get.useQuery(
    { id: order?.eventId ?? "" },
    { enabled: Boolean(order?.eventId) }
  );

  const [refundError, setRefundError] = useState<string | null>(null);
  const updateStatus = trpc.orders.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("Order cancelled. Its tickets no longer work.");
      setConfirm(null);
      void utils.orders.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  const refund = trpc.orders.refund.useMutation({
    onSuccess: (result) => {
      toast.success(
        result.bankRefunded
          ? "Refund sent. The money is on its way back to the buyer's card."
          : "Order marked as refunded. Its tickets no longer work."
      );
      setConfirm(null);
      setRefundError(null);
      void utils.orders.invalidate();
    },
    onError: (error) => setRefundError(error.message),
  });
  const sendTicket = trpc.guests.sendTicketEmail.useMutation();

  const resendTickets = async () => {
    if (!order) return;
    const guestIds = [...new Set(order.tickets.map((ticket) => ticket.guestId).filter(Boolean))] as string[];
    if (!guestIds.length) {
      toast.error("This order has no tickets to send.");
      return;
    }
    setSending(true);
    let failed = 0;
    for (const guestId of guestIds) {
      try {
        await sendTicket.mutateAsync({ guestId });
      } catch {
        failed += 1;
      }
    }
    setSending(false);
    if (failed) toast.error(`${failed} ticket email${failed === 1 ? "" : "s"} could not be sent`);
    else toast.success(`Tickets sent again to ${order.email ?? "the buyer"}`);
  };

  const currency = order?.currency ?? "BHD";
  const paidOnline = order?.paymentMethod === "benefit" || order?.paymentMethod === "mpgs";
  const bankName = order?.paymentMethod === "benefit" ? "BENEFIT" : "eazyPay (Visa / Mastercard)";
  const paidAt = order ? parseDbTimestamp(order.completedAt ?? order.createdAt).getTime() : 0;
  // eslint-disable-next-line react-hooks/purity
  const olderThan14Days = order?.paymentMethod === "benefit" && Date.now() - paidAt > 14 * 24 * 60 * 60 * 1000;
  const refundInfo = (order?.metadata as { refund?: { at?: string; bank?: { gateway?: string } | null } } | null)?.refund;
  const canChange = order?.status === "completed" || order?.status === "pending";

  return (
    <Dialog
      open={Boolean(orderId)}
      onOpenChange={(open) => {
        if (!open) {
          setConfirm(null);
          setRefundError(null);
        }
        onOpenChange(open);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Order {order?.orderNumber ?? ""}</DialogTitle>
          <DialogDescription>
            {event?.title ? (
              <Link href={`/dashboard/events/${order?.eventId}`} className="text-primary hover:underline">
                {event.title}
              </Link>
            ) : (
              "Order details"
            )}
          </DialogDescription>
        </DialogHeader>

        {isLoading || !order ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Loading order…</div>
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={cn("rounded-full border-none px-3 py-1 font-bold", orderStatusClass(order.status))}>
                {orderStatusLabel(order.status)}
              </Badge>
              <span className="text-muted-foreground">{paymentMethodLabel(order.paymentMethod)}</span>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <dt className="text-muted-foreground">Buyer</dt>
              <dd className="font-semibold">{order.name || "No name"}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{order.email || "No email"}</dd>
              <dt className="text-muted-foreground">Date</dt>
              <dd>{format(parseDbTimestamp(order.completedAt ?? order.createdAt), "d MMM yyyy, h:mm a")}</dd>
            </dl>

            <div className="rounded-2xl border border-border">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 border-b border-border p-3 last:border-b-0">
                  <span>
                    {item.quantity} × {item.ticketTypeName ?? "Ticket"}
                  </span>
                  <span className="font-semibold">{formatAmount(item.total ?? 0, currency)}</span>
                </div>
              ))}
              {order.discount ? (
                <div className="flex justify-between p-3 text-muted-foreground">
                  <span>Discount</span>
                  <span>-{formatAmount(order.discount, currency)}</span>
                </div>
              ) : null}
              <div className="flex justify-between bg-muted/50 p-3 font-black">
                <span>Total</span>
                <span>{formatAmount(order.total ?? 0, currency)}</span>
              </div>
            </div>

            {order.tickets.length ? (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Tickets</p>
                {order.tickets.map((ticket) => (
                  <div key={ticket.id} className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <Ticket className="h-4 w-4 shrink-0 text-primary" />
                      <span className="truncate">{ticket.attendeeName || order.name || "Guest"}</span>
                    </span>
                    <span
                      className={cn(
                        "text-xs font-bold",
                        ticket.status === "voided" ? "text-red-500" : ticket.status === "used" ? "text-muted-foreground" : "text-green-600"
                      )}
                    >
                      {ticket.status === "voided" ? "Cancelled" : ticket.status === "used" ? "Checked in" : "Valid"}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {order.status === "refunded" && refundInfo?.at ? (
              <p className="rounded-2xl bg-muted/50 p-3 text-muted-foreground">
                Refunded on {format(parseDbTimestamp(refundInfo.at), "d MMM yyyy, h:mm a")}
                {refundInfo.bank ? " through the bank." : " (recorded here only, no money sent by the website)."}
              </p>
            ) : null}

            {confirm === "refunded" ? (
              <div className="space-y-3 rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
                <p className="font-semibold">
                  {paidOnline ? `Refund ${formatAmount(order.total ?? 0, currency)} to the buyer?` : "Mark this order as refunded?"}
                </p>
                <p className="text-muted-foreground">
                  {paidOnline
                    ? `The money goes back to the card they paid with, through ${bankName}. It usually shows on their card within a few working days.`
                    : "This order was not paid online, so no money is sent. It is only recorded here."}{" "}
                  Its tickets will stop working at the door.
                </p>
                {olderThan14Days ? (
                  <p className="font-semibold text-amber-700 dark:text-amber-400">
                    This payment is older than 14 days. BENEFIT may refuse the refund.
                  </p>
                ) : null}
                {refundError ? (
                  <p role="alert" className="rounded-xl bg-red-500/10 p-3 font-semibold text-red-700 dark:text-red-400">
                    Refund not done: {refundError}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    disabled={refund.isPending}
                    onClick={() => {
                      setRefundError(null);
                      refund.mutate({ id: order.id });
                    }}
                  >
                    {refund.isPending ? "Sending to the bank…" : paidOnline ? (refundError ? "Try again" : "Yes, refund the money") : "Yes, mark refunded"}
                  </Button>
                  <Button variant="ghost" disabled={refund.isPending} onClick={() => { setConfirm(null); setRefundError(null); }}>
                    Keep order
                  </Button>
                </div>
              </div>
            ) : confirm === "cancelled" ? (
              <div className="space-y-3 rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
                <p className="font-semibold">Cancel this order?</p>
                <p className="text-muted-foreground">
                  Its tickets will stop working at the door. No money is sent back.
                  {paidOnline && order.status === "completed" ? " To give the money back, use Refund instead." : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    disabled={updateStatus.isPending}
                    onClick={() => updateStatus.mutate({ id: order.id, status: "cancelled" })}
                  >
                    {updateStatus.isPending ? "Saving…" : "Yes, cancel order"}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirm(null)}>
                    Keep order
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                {order.status === "completed" ? (
                  <Button variant="outline" disabled={sending || !order.email} onClick={() => void resendTickets()}>
                    <Mail className="mr-2 h-4 w-4" />
                    {sending ? "Sending…" : "Resend tickets"}
                  </Button>
                ) : null}
                {canChange ? (
                  <>
                    {order.status === "completed" ? (
                      <Button variant="outline" onClick={() => setConfirm("refunded")}>
                        <RotateCcw className="mr-2 h-4 w-4" /> {paidOnline ? "Refund money" : "Mark refunded"}
                      </Button>
                    ) : null}
                    <Button variant="outline" className="text-red-600" onClick={() => setConfirm("cancelled")}>
                      <Ban className="mr-2 h-4 w-4" /> Cancel order
                    </Button>
                  </>
                ) : null}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
