"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { parseDbTimestamp } from "@/lib/timezones";
import { DataTable } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import { Download, Loader2, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { use, useState } from "react";
import { format } from "date-fns";
import { trpc } from "@/lib/trpc/client";
import { formatAmount } from "@/lib/marketplace";
import { OrderFixActions, PaidNoTicketBadge, PaidNoTicketBanner } from "@/components/orders/paid-no-ticket";
import {
  OrderDetailsDialog,
  orderStatusLabel,
  paymentMethodLabel,
} from "@/components/dashboard/order-details-dialog";

export default function OrdersPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const { data: access } = trpc.settings.getAccess.useQuery();
  const readOnly = access === undefined || access.readOnly === true;
  const [onlyAttention, setOnlyAttention] = useState(false);
  const { data, isLoading } = trpc.orders.list.useQuery({
    eventId,
    limit: 200,
  });

  const allOrders = data?.orders ?? [];
  const attentionCount = allOrders.filter((order) => order.attentionReason).length;
  const orders = onlyAttention ? allOrders.filter((order) => order.attentionReason) : allOrders;
  const utils = trpc.useUtils();
  const [downloading, setDownloading] = useState(false);

  // Orders can't be created by hand here yet, so the header offers a download instead.
  async function downloadOrders() {
    setDownloading(true);
    try {
      const payload = await utils.reports.exportOrdersCsv.fetch({ eventId });
      const blob = new Blob(["\uFEFF", payload.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = payload.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  }

  const downloadButton = (
    <Button variant="outline" className="gap-2" onClick={() => void downloadOrders()} disabled={downloading}>
      {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download orders
    </Button>
  );

  const columns = [
    {
      accessorKey: "orderNumber",
      header: "Order #",
    },
    {
      accessorKey: "name",
      header: "Buyer",
      cell: ({ row }: any) => {
        const transfers = (row.original.transfers ?? []) as Array<{ toName: string | null; toEmail: string }>;
        return (
          <div>
            <span>{row.original.name}</span>
            {transfers.map((transfer, index) => (
              <p key={index} className="text-xs text-muted-foreground">
                1 ticket transferred to {transfer.toName ? `${transfer.toName} (${transfer.toEmail})` : transfer.toEmail}
              </p>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: "createdAt",
      header: "Date",
      cell: ({ row }: any) => <span>{format(parseDbTimestamp(row.original.createdAt), "MMM d, yyyy")}</span>
    },
    {
      accessorKey: "total",
      header: "Total",
      cell: ({ row }: any) => <span>{formatAmount(row.original.total, row.original.currency ?? "BHD")}</span>
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }: any) => (
        <div className="space-y-1">
          <span>{orderStatusLabel(row.original.status)}</span>
          <PaidNoTicketBadge order={row.original} />
        </div>
      )
    },
    {
      accessorKey: "paymentMethod",
      header: "Paid with",
      cell: ({ row }: any) => <span className="text-muted-foreground">{paymentMethodLabel(row.original.paymentMethod)}</span>
    },
    ...(readOnly
      ? []
      : [
          {
            id: "open",
            header: "",
            cell: ({ row }: any) => (
              <Button size="sm" variant="outline" onClick={() => setOpenOrderId(row.original.id)}>
                View
              </Button>
            ),
          },
          {
            id: "fix",
            header: "",
            cell: ({ row }: any) => <OrderFixActions order={row.original} compact />,
          },
        ]),
  ];

  const dialog = (
    <OrderDetailsDialog
      orderId={openOrderId}
      onOpenChange={(open) => {
        if (!open) setOpenOrderId(null);
      }}
    />
  );

  if (!isLoading && allOrders.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Orders</h1>
            <p className="text-muted-foreground">Ticket purchases for this event.</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed p-12 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <ShoppingCart className="h-8 w-8 text-primary" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">No orders yet</h3>
          <p className="mt-2 text-sm text-muted-foreground max-w-sm">
            When attendees buy tickets online, their orders will appear here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Orders</h1>
          <p className="text-muted-foreground">
            {(data?.total ?? orders.length)} order{(data?.total ?? orders.length) !== 1 ? "s" : ""}
            {(data?.total ?? 0) > orders.length ? ` · showing the latest ${orders.length}, download for all` : ""}
          </p>
        </div>
        {downloadButton}
      </div>

      {onlyAttention ? (
        <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm">
          <span className="font-semibold">Showing paid orders with no ticket</span>
          <Button variant="outline" size="sm" onClick={() => setOnlyAttention(false)}>Show all orders</Button>
        </div>
      ) : (
        <PaidNoTicketBanner count={attentionCount} onShow={() => setOnlyAttention(true)} />
      )}

      <DataTable
        columns={columns}
        data={orders}
        searchKey="name"
        searchPlaceholder="Search buyer name..."
        isLoading={isLoading}
      />
      {dialog}
    </div>
  );
}
