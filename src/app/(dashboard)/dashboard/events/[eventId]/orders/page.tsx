"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { parseDbTimestamp } from "@/lib/timezones";
import { DataTable } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import { ShoppingCart } from "lucide-react";

import { use, useState } from "react";
import { format } from "date-fns";
import { trpc } from "@/lib/trpc/client";
import { formatAmount } from "@/lib/marketplace";
import {
  OrderDetailsDialog,
  orderStatusLabel,
  paymentMethodLabel,
} from "@/components/dashboard/order-details-dialog";

export default function OrdersPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);

  const { data, isLoading } = trpc.orders.list.useQuery({
    eventId,
    limit: 50,
  });

  const orders = data?.orders ?? [];

  const columns = [
    {
      accessorKey: "orderNumber",
      header: "Order #",
    },
    {
      accessorKey: "name",
      header: "Buyer",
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
      cell: ({ row }: any) => <span>{orderStatusLabel(row.original.status)}</span>
    },
    {
      accessorKey: "paymentMethod",
      header: "Paid with",
      cell: ({ row }: any) => <span className="text-muted-foreground">{paymentMethodLabel(row.original.paymentMethod)}</span>
    },
    {
      id: "open",
      header: "",
      cell: ({ row }: any) => (
        <Button size="sm" variant="outline" onClick={() => setOpenOrderId(row.original.id)}>
          View
        </Button>
      ),
    },
  ];

  const dialog = (
    <OrderDetailsDialog
      orderId={openOrderId}
      onOpenChange={(open) => {
        if (!open) setOpenOrderId(null);
      }}
    />
  );

  if (!isLoading && orders.length === 0) {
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
            When people buy tickets for this event, their orders will appear here.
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
            {orders.length} order{orders.length !== 1 ? "s" : ""}
          </p>
        </div>
      </div>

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
