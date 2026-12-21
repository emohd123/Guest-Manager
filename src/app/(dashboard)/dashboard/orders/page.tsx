"use client";

import { parseDbTimestamp } from "@/lib/timezones";
import {
  DollarSign,
  Download,
  Package,
  Search,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { cn } from "@/lib/utils";
import { formatAmount, formatMoney } from "@/lib/marketplace";
import { trpc } from "@/lib/trpc/client";
import { OrderFixActions, PaidNoTicketBadge, PaidNoTicketBanner } from "@/components/orders/paid-no-ticket";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";

export default function OrdersPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");

  // The dashboard home alert links here with ?show=attention.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("show") === "attention") setStatus("attention");
  }, []);

  const { data: access } = trpc.settings.getAccess.useQuery();
  const readOnly = access?.readOnly === true;
  const { data: statsData } = trpc.orders.stats.useQuery({});
  const { data: attention } = trpc.orders.attention.useQuery(undefined, { enabled: access !== undefined && !readOnly && access.scoped !== true });
  const needsAttention = status === "attention";
  const { data, isLoading } = trpc.orders.list.useQuery({
    search: search || undefined,
    needsAttention: needsAttention || undefined,
    status: status !== "all" && !needsAttention ? (status as "cart" | "pending" | "completed" | "cancelled" | "refunded") : undefined,
    limit: 50,
    offset: 0,
  });

  // "Export Data" previously had no click handler. Export the orders currently
  // listed (same search/status filter) as CSV. Totals are stored in hundredths.
  const exportOrdersCsv = () => {
    const orders = data?.orders ?? [];
    if (!orders.length) return;
    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Order Number", "Customer", "Email", "Status", "Total", "Currency", "Created At"],
      ...orders.map((order) => [
        order.orderNumber,
        order.name,
        order.email,
        order.status,
        ((order.total ?? 0) / 100).toFixed(3),
        order.currency ?? "BHD",
        order.createdAt ? String(order.createdAt) : "",
      ]),
    ];
    const csv = rows.map((row) => row.map(escape).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `orders-${format(new Date(), "yyyy-MM-dd")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Order totals are stored in hundredths and charged in BHD.
  const totalRevenue = statsData?.revenue ?? 0;
  const avgOrderValue = statsData?.totalOrders
    ? Math.round(totalRevenue / statsData.totalOrders)
    : 0;

  // Figures are all-time totals of completed orders (no fake trend badges).
  const orderStats = [
    {
      label: "Gross Revenue",
      value: formatAmount(totalRevenue, "BHD"),
      icon: DollarSign,
      sub: "Completed orders, all time"
    },
    {
      label: "Total Orders",
      value: (statsData?.totalOrders ?? 0).toString(),
      icon: ShoppingCart,
      sub: "Completed orders"
    },
    {
      label: "Tickets Sold",
      value: (statsData?.ticketsSold ?? 0).toString(),
      icon: Package,
      sub: "Units sold"
    },
    {
      label: "Avg Order",
      value: formatAmount(avgOrderValue, "BHD"),
      icon: TrendingUp,
      sub: "Per completed order"
    },
  ];

  return (
    <div className="space-y-12 pb-20">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 px-2">
        <div>
          <h1 className="text-4xl font-black text-foreground dark:text-white italic tracking-tighter">Finance</h1>
          <p className="text-muted-foreground dark:text-white/40 font-bold uppercase tracking-[0.2em] text-[10px] mt-2">
            Real-time transaction tracking
          </p>
        </div>
        <Button
          onClick={exportOrdersCsv}
          disabled={!data?.orders?.length}
          className="theme-ghost-surface h-14 px-8 rounded-2xl font-black text-base transition-all hover:-translate-y-1 flex gap-3"
        >
          <Download className="h-6 w-6" />
          Export Data
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 px-2">
        {orderStats.map((stat, idx) => (
          <motion.div
            key={stat.label}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: idx * 0.1 }}
            className="theme-panel group relative overflow-hidden p-8 transition-all hover:bg-muted/60 dark:hover:bg-white/8"
          >
            <div className="relative z-10 flex flex-col h-full">
              <div className="flex items-center justify-between mb-6">
                <div className="p-3 rounded-2xl bg-primary/10 text-primary group-hover:scale-110 transition-transform duration-500">
                  <stat.icon className="h-6 w-6" />
                </div>
              </div>
              <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground dark:text-white/30">{stat.label}</p>
              <h2 className="mb-4 text-3xl font-black text-foreground dark:text-white italic tracking-tight">{stat.value}</h2>
              <p className="mt-auto text-[10px] font-bold uppercase tracking-tighter text-muted-foreground/70 dark:text-white/10">{stat.sub}</p>
            </div>
            {/* Visual Flare */}
            <div className="absolute -right-4 -bottom-4 h-24 w-24 bg-primary/5 rounded-full blur-3xl group-hover:bg-primary/10 transition-colors" />
          </motion.div>
        ))}
      </div>

      {/* History Section */}
      <div className="space-y-6">
        {!needsAttention ? (
          <div className="px-2">
            <PaidNoTicketBanner count={attention?.count ?? 0} onShow={() => setStatus("attention")} />
          </div>
        ) : null}
        <div className="flex items-center gap-4 px-2">
          <h2 className="text-xl font-black text-foreground dark:text-white italic">Transaction History</h2>
          <div className="h-px flex-1 bg-border dark:bg-white/5" />
        </div>

        <div className="px-2 flex flex-col gap-6 sm:flex-row">
          <div className="relative group flex-1">
            <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary dark:text-white/30" />
            <Input
              placeholder="Order Number, Name or Email..."
              className="theme-input h-14 rounded-2xl pl-12 transition-all"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="theme-input h-14 w-[220px] rounded-2xl font-bold focus:ring-primary">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent className="rounded-2xl border border-border bg-popover text-popover-foreground dark:border-white/10 dark:bg-[#1A1C30] dark:text-white">
              <SelectItem value="all" className="rounded-xl">All Statuses</SelectItem>
              <SelectItem value="attention" className="rounded-xl text-red-500">Paid – no ticket</SelectItem>
              <SelectItem value="completed" className="rounded-xl">Completed</SelectItem>
              <SelectItem value="pending" className="rounded-xl">Pending</SelectItem>
              <SelectItem value="refunded" className="rounded-xl">Refunded</SelectItem>
              <SelectItem value="cancelled" className="rounded-xl">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="theme-panel p-20 text-center">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
            <p className="text-muted-foreground dark:text-white/40 font-black uppercase tracking-widest text-xs">Syncing Ledger...</p>
          </div>
        ) : !data?.orders?.length ? (
          <div className="theme-panel p-24 text-center">
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-muted dark:bg-white/3">
              <Package className="h-10 w-10 text-muted-foreground/30 dark:text-white/10" />
            </div>
            <h3 className="mb-2 text-xl font-black text-foreground dark:text-white">No Transactions</h3>
            <p className="mx-auto max-w-xs text-sm text-muted-foreground dark:text-white/30">
              {needsAttention
                ? "Every paid order has its tickets."
                : "We couldn\u2019t find any orders matching your current filters."}
            </p>
          </div>
        ) : (
          <div className="theme-panel overflow-hidden backdrop-blur-3xl">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-muted-foreground dark:border-white/5 dark:bg-white/5 dark:text-white/40">
                    <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Reference</th>
                    <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Client</th>
                    <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Amount</th>
                    <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Status</th>
                    <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Timestamp</th>
                    {!readOnly ? <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Fix</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border dark:divide-white/5">
                  {data.orders.map((order) => (
                    <tr key={order.id} className="group transition-all hover:bg-muted/40 dark:hover:bg-white/5">
                      <td className="py-6 px-8">
                        <span className="font-mono font-black text-primary text-xs tracking-tighter">{order.orderNumber}</span>
                      </td>
                      <td className="py-6 px-8">
                        <div className="flex flex-col">
                          <p className="mb-1 font-bold text-foreground dark:text-white leading-none">{order.name || "Anonymous"}</p>
                          <p className="text-[10px] font-medium text-muted-foreground dark:text-white/40">{order.email}</p>
                        </div>
                      </td>
                      <td className="py-6 px-8">
                        <span className="font-black text-foreground dark:text-white italic">
                          {formatMoney(order.total ?? 0, order.currency ?? "BHD")}
                        </span>
                      </td>
                      <td className="py-6 px-8 text-sm">
                        <Badge
                          className={cn(
                            "rounded-full px-3 py-1 font-bold uppercase tracking-widest text-[10px] border-none shadow-sm",
                            order.status === "completed" ? "bg-green-500/20 text-green-400" :
                            order.status === "pending" ? "bg-amber-500/20 text-amber-400" :
                            "bg-red-500/20 text-red-400"
                          )}
                        >
                          {order.status}
                        </Badge>
                        <PaidNoTicketBadge order={order} className="mt-2" />
                      </td>
                      <td className="py-3 px-8 text-muted-foreground dark:text-white/40 font-bold uppercase tracking-tighter text-[10px]">
                        {format(parseDbTimestamp(order.createdAt), "MMM d, HH:mm")}
                      </td>
                      {!readOnly ? (
                        <td className="py-3 px-8">
                          <OrderFixActions order={order} compact />
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Stripe Section */}
      <motion.div
        initial={{ y: 20, opacity: 0 }}
        whileInView={{ y: 0, opacity: 1 }}
        viewport={{ once: true }}
        className="mx-2 flex flex-col items-center justify-between gap-8 rounded-[40px] border border-[#635BFF]/30 bg-linear-to-br from-[#635BFF]/20 to-transparent p-10 md:flex-row"
      >
        <div className="flex items-center gap-8">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-[#635BFF] shadow-2xl shadow-[#635BFF]/40">
            <span className="text-4xl font-black text-white italic">S</span>
          </div>
          <div>
            <h3 className="mb-2 text-2xl font-black text-foreground dark:text-white italic tracking-tight">Stripe Gateway</h3>
            <p className="text-[#635BFF] font-bold uppercase tracking-widest text-[10px]">
              Ready for secure global transactions
            </p>
          </div>
        </div>
        <Button className="h-14 px-10 rounded-2xl bg-[#635BFF] hover:bg-[#635BFF]/90 text-white font-black text-base shadow-2xl shadow-[#635BFF]/20 transition-all hover:-translate-y-1">
          Connect Stripe
        </Button>
      </motion.div>
    </div>
  );
}
