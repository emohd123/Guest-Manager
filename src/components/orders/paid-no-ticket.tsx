"use client";

import { AlertTriangle, Loader2, MailCheck, Ticket } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { trpc } from "@/lib/trpc/client";

type FixableOrder = {
  id: string;
  orderNumber: string;
  status: string | null;
  email: string | null;
  attentionReason?: string | null;
  bankReference?: string | null;
};

/** Red label for an order the bank took money for but that has no tickets. */
export function PaidNoTicketBadge({ order, className }: { order: FixableOrder; className?: string }) {
  if (!order.attentionReason) return null;
  return (
    <div className={cn("flex max-w-xs flex-col gap-1", className)}>
      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-red-500">
        <AlertTriangle className="h-3 w-3" /> Paid – no ticket
      </span>
      <span className="whitespace-normal text-[11px] leading-snug text-muted-foreground" title={order.attentionReason}>
        {order.attentionReason.length > 90 ? `${order.attentionReason.slice(0, 90)}…` : order.attentionReason}
        {order.bankReference ? ` · Bank ref ${order.bankReference}` : ""}
      </span>
    </div>
  );
}

/**
 * "Issue ticket & email" for stuck paid orders, "Resend tickets" for
 * completed ones. Hidden for read-only accounts.
 */
export function OrderFixActions({ order, readOnly, compact }: { order: FixableOrder; readOnly?: boolean; compact?: boolean }) {
  const utils = trpc.useUtils();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const refresh = () => {
    void utils.orders.list.invalidate();
    void utils.orders.get.invalidate();
    void utils.orders.attention.invalidate();
    void utils.orders.stats.invalidate();
  };
  const issue = trpc.orders.issueTickets.useMutation({
    onSuccess: (result) => {
      refresh();
      if (result.status === "paid") {
        toast.success(
          result.seatDropped
            ? `Tickets issued and emailed to ${order.email}. The seat had run out, so seat this guest by hand.`
            : `Tickets issued and emailed to ${order.email}.`,
        );
      } else {
        toast.error("Tickets could still not be issued. The reason is saved on the order.");
      }
    },
    onError: (error) => toast.error(error.message),
  });
  const resend = trpc.orders.resendTickets.useMutation({
    onSuccess: (result) => toast.success(`Sent ${result.sent} of ${result.total} ticket${result.total === 1 ? "" : "s"} to ${result.emails.join(", ")}.`),
    onError: (error) => toast.error(error.message),
  });

  if (readOnly) return null;

  if (order.attentionReason) {
    return (
      <>
        <Button
          size={compact ? "sm" : "default"}
          className="gap-2 bg-red-600 font-bold text-white hover:bg-red-700"
          disabled={issue.isPending}
          onClick={() => setConfirmOpen(true)}
        >
          {issue.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}
          Issue ticket &amp; email
        </Button>
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Issue the tickets for {order.orderNumber}?</AlertDialogTitle>
              <AlertDialogDescription>
                The bank confirmed this payment. This creates the tickets, marks the order completed and emails the
                tickets to {order.email ?? "the buyer"}. If their seat was released, the ticket is issued without a seat.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={() => issue.mutate({ id: order.id })}>
                Issue ticket &amp; email
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  if (order.status === "completed") {
    return (
      <Button
        size="sm"
        variant="outline"
        className="gap-2"
        disabled={resend.isPending}
        onClick={() => resend.mutate({ id: order.id })}
      >
        {resend.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailCheck className="h-4 w-4" />}
        Resend tickets
      </Button>
    );
  }
  return null;
}

/** Red banner with the number of paid orders that have no tickets. */
export function PaidNoTicketBanner({ count, onShow, actionLabel = "Show them" }: { count: number; onShow?: () => void; actionLabel?: string }) {
  if (!count) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-red-500/20 p-2 text-red-500">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div>
          <p className="font-bold text-foreground">
            {count} paid order{count === 1 ? "" : "s"} with no ticket
          </p>
          <p className="text-sm text-muted-foreground">
            The bank took the money but the tickets were not issued. Press &quot;Issue ticket &amp; email&quot; to fix each one.
          </p>
        </div>
      </div>
      {onShow ? (
        <Button className="shrink-0 bg-red-600 font-bold text-white hover:bg-red-700" onClick={onShow}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
