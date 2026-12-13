"use client";

import { parseDbTimestamp } from "@/lib/timezones";
import Link from "next/link";
import { format } from "date-fns";
import { trpc } from "@/lib/trpc/client";
import {
  CalendarDays,
  Users,
  CheckCircle,
  TrendingUp,
  Download,
  ArrowRight,
  DollarSign
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { formatAmount } from "@/lib/marketplace";

export default function ReportsPage() {
  const { data: eventStats, isLoading: statsLoading } = trpc.events.stats.useQuery();
  const { data: eventsData, isLoading: eventsLoading } = trpc.events.list.useQuery({
    limit: 20,
    offset: 0,
  });
  const { data: orderStats } = trpc.orders.stats.useQuery({});
  const { data: sales } = trpc.orders.summary.useQuery();
  const { data: statusCounts } = trpc.events.statusCounts.useQuery();
  const { data: salesByEvent } = trpc.orders.byEvent.useQuery();
  const salesFor = (eventId: string) => salesByEvent?.find((entry) => entry.eventId === eventId);

  // "Download report": one row per event with its real sales and capacity.
  const downloadReport = () => {
    const events = eventsData?.events ?? [];
    const escape = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const header = ["Event", "Status", "Date", "Tickets sold", "Capacity", "Orders", "Revenue (BHD)"];
    const lines = events.map((event) => {
      const entry = salesFor(event.id);
      return [
        event.title,
        event.status,
        event.startsAt ? format(parseDbTimestamp(event.startsAt), "yyyy-MM-dd HH:mm") : "",
        entry?.ticketsSold ?? 0,
        entry?.capacity || "",
        entry?.orders ?? 0,
        ((entry?.revenue ?? 0) / 100).toFixed(3),
      ].map(escape).join(",");
    });
    const csv = [header.map(escape).join(","), ...lines].join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `iticket-report-${format(new Date(), "yyyy-MM-dd")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const totalEvents = eventStats?.total ?? 0;
  const totalGuests = eventStats?.totalGuests ?? 0;
  const totalCheckIns = eventStats?.totalCheckIns ?? 0;
  const attendanceRate = totalGuests > 0 ? Math.round((totalCheckIns / totalGuests) * 100) : 0;

  const overviewStats = [
    {
      title: "Active Events",
      value: statsLoading ? "—" : totalEvents.toString(),
      icon: CalendarDays,
      sub: "Total registered",
      delay: 0
    },
    {
      title: "Guest List",
      value: statsLoading ? "—" : totalGuests.toString(),
      icon: Users,
      sub: "Across all events",
      delay: 0.1
    },
    {
      title: "Check-ins",
      value: statsLoading ? "—" : totalCheckIns.toString(),
      icon: CheckCircle,
      sub: "Verified arrivals",
      delay: 0.2
    },
    {
      title: "Attendance",
      value: statsLoading ? "—" : `${attendanceRate}%`,
      icon: TrendingUp,
      sub: "Average rate",
      delay: 0.3
    },
  ];

  return (
    <div className="space-y-12 pb-20 px-2">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <motion.div
          initial={{ x: -20, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
        >
          <h1 className="text-4xl font-black text-foreground dark:text-white italic tracking-tighter uppercase transition-all">Analytics</h1>
          <p className="text-muted-foreground dark:text-white/40 font-bold uppercase tracking-[0.2em] text-[10px] mt-2">
            Dynamic performance metrics
          </p>
        </motion.div>
        <Button
          onClick={downloadReport}
          disabled={!eventsData?.events?.length}
          className="theme-ghost-surface h-14 px-8 rounded-2xl font-black text-base transition-all hover:-translate-y-1 flex gap-3 group"
        >
          <Download className="h-6 w-6 group-hover:animate-bounce" />
          Download Report
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {overviewStats.map((stat) => (
          <motion.div
            key={stat.title}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: stat.delay }}
            className="theme-panel group relative overflow-hidden p-8 transition-all hover:bg-muted/60 dark:hover:bg-white/8"
          >
            <div className="relative z-10">
              <div className="p-3 w-fit rounded-2xl bg-primary/10 text-primary mb-6 group-hover:scale-110 transition-transform duration-500">
                <stat.icon className="h-6 w-6" />
              </div>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground dark:text-white/30 mb-1">{stat.title}</p>
              <h2 className="text-3xl font-black text-foreground dark:text-white italic tracking-tight">{stat.value}</h2>
              <p className="text-[10px] font-bold text-muted-foreground/70 dark:text-white/10 uppercase tracking-tighter mt-4">{stat.sub}</p>
            </div>
            <div className="absolute -right-4 -bottom-4 h-24 w-24 bg-primary/5 rounded-full blur-3xl group-hover:bg-primary/10 transition-colors" />
          </motion.div>
        ))}
      </div>

      <Tabs defaultValue="events" className="space-y-10">
        <TabsList className="h-auto rounded-2xl border border-border bg-card/90 p-1 dark:border-white/10 dark:bg-white/5">
          <TabsTrigger value="events" className="rounded-xl px-8 py-3 font-black text-xs uppercase tracking-widest data-[state=active]:bg-primary data-[state=active]:text-white transition-all italic">Events</TabsTrigger>
          <TabsTrigger value="attendance" className="rounded-xl px-8 py-3 font-black text-xs uppercase tracking-widest data-[state=active]:bg-primary data-[state=active]:text-white transition-all italic">Attendance</TabsTrigger>
          <TabsTrigger value="revenue" className="rounded-xl px-8 py-3 font-black text-xs uppercase tracking-widest data-[state=active]:bg-primary data-[state=active]:text-white transition-all italic">Sales</TabsTrigger>
        </TabsList>

        <TabsContent value="events" className="mt-0 outline-none">
          <div className="theme-panel overflow-hidden backdrop-blur-3xl">
            <div className="flex items-center justify-between border-b border-border p-8 dark:border-white/5">
              <div>
                <h3 className="text-xl font-black text-foreground dark:text-white italic leading-none mb-2">Performance Index</h3>
                <p className="text-muted-foreground dark:text-white/30 text-[10px] font-bold uppercase tracking-widest">Recent Event Results</p>
              </div>
              <Link href="/dashboard/events/new">
                <Button className="rounded-xl bg-primary text-white font-black px-6 text-xs italic tracking-tight uppercase">New Event</Button>
              </Link>
            </div>
            
            {eventsLoading ? (
              <div className="p-20 text-center">
                <div className="h-10 w-10 animate-spin border-4 border-primary border-t-transparent rounded-full mx-auto" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground dark:border-white/5 dark:text-white/20">
                      <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Reference</th>
                      <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Title</th>
                      <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Status</th>
                      <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Date</th>
                      <th className="py-6 px-8 font-black uppercase tracking-widest text-[10px]">Tickets sold</th>
                      <th className="py-6 px-8 text-right font-black uppercase tracking-widest text-[10px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border dark:divide-white/5">
                    {eventsData?.events.map((event) => (
                      <tr key={event.id} className="group transition-all hover:bg-muted/40 dark:hover:bg-white/5">
                        <td className="py-6 px-8">
                          <span className="font-mono text-xs font-black text-primary italic">#{event.id.slice(0, 6)}</span>
                        </td>
                        <td className="py-6 px-8">
                          <p className="mb-1 text-base font-bold text-foreground dark:text-white leading-none">{event.title}</p>
                          <p className="text-[10px] font-bold text-muted-foreground dark:text-white/20 uppercase tracking-tighter">{event.eventType}</p>
                        </td>
                        <td className="py-6 px-8">
                          <Badge className={cn(
                            "rounded-full px-3 py-1 font-black text-[9px] uppercase tracking-widest border-none",
                            event.status === "published" ? "bg-green-500/20 text-green-400" : "bg-muted text-muted-foreground dark:bg-white/10 dark:text-white/40"
                          )}>
                            {event.status}
                          </Badge>
                        </td>
                        <td className="py-6 px-8 font-bold text-muted-foreground dark:text-white/40 italic">
                          {format(parseDbTimestamp(event.startsAt), "MMM d, yyyy")}
                        </td>
                        <td className="py-6 px-8">
                          {(() => {
                            const entry = salesFor(event.id);
                            const sold = entry?.ticketsSold ?? 0;
                            const capacity = entry?.capacity ?? 0;
                            const percent = capacity > 0 ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;
                            return (
                              <div className="flex items-center gap-2">
                                {capacity > 0 ? (
                                  <div className="h-1.5 w-16 bg-muted rounded-full overflow-hidden dark:bg-white/5">
                                    <motion.div initial={{ width: 0 }} animate={{ width: `${percent}%` }} className="h-full bg-primary" />
                                  </div>
                                ) : null}
                                <span className="text-xs font-black text-foreground dark:text-white whitespace-nowrap">
                                  {sold}{capacity > 0 ? ` / ${capacity}` : ""}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-6 px-8 text-right">
                          <Link href={`/dashboard/events/${event.id}`}>
                            <Button variant="ghost" className="h-10 w-10 p-0 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground dark:text-white/30 dark:hover:bg-white/10 dark:hover:text-white">
                              <ArrowRight className="h-5 w-5" />
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="attendance" className="mt-0 outline-none">
          <div className="grid gap-10 lg:grid-cols-2">
            <motion.div 
              initial={{ x: -20, opacity: 0 }}
              whileInView={{ x: 0, opacity: 1 }}
              className="rounded-[40px] bg-muted/40 dark:bg-white/5 border border-border dark:border-white/10 p-10 flex flex-col justify-between overflow-hidden relative"
            >
              <div className="relative z-10">
                <h3 className="text-2xl font-black text-white italic mb-2">Arrival Velocity</h3>
                <p className="text-muted-foreground dark:text-white/30 font-bold uppercase tracking-widest text-[10px] mb-10">Global checked-in metrics</p>
                
                <div className="space-y-8">
                    <div>
                      <div className="flex justify-between items-end mb-3">
                        <span className="text-xs font-black text-muted-foreground dark:text-white/60 uppercase tracking-tighter">Verified arrivals</span>
                        <span className="text-3xl font-black text-white italic">{attendanceRate}%</span>
                      </div>
                      <div className="h-4 bg-muted/40 dark:bg-white/5 rounded-full overflow-hidden p-1 border border-border dark:border-white/5">
                        <motion.div 
                          initial={{ width: 0 }}
                          whileInView={{ width: `${attendanceRate}%` }}
                          transition={{ duration: 1, ease: "easeOut" }}
                          className="h-full bg-primary rounded-full shadow-[0_0_20px_rgba(255,107,107,0.5)]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-6 pt-4">
                      <div className="p-6 rounded-[24px] bg-muted/40 dark:bg-white/3 border border-border dark:border-white/5">
                         <p className="text-[9px] font-black text-muted-foreground dark:text-white/20 uppercase tracking-widest mb-2">Checked In</p>
                         <p className="text-xl font-black text-white italic">{totalCheckIns}</p>
                      </div>
                      <div className="p-6 rounded-[24px] bg-muted/40 dark:bg-white/3 border border-border dark:border-white/5">
                         <p className="text-[9px] font-black text-muted-foreground dark:text-white/20 uppercase tracking-widest mb-2">Remaining</p>
                         <p className="text-xl font-black text-white italic">{totalGuests - totalCheckIns}</p>
                      </div>
                    </div>
                </div>
              </div>
              <div className="absolute -left-20 -bottom-20 h-64 w-64 bg-primary/5 rounded-full blur-[100px]" />
            </motion.div>

            <motion.div 
              initial={{ x: 20, opacity: 0 }}
              whileInView={{ x: 0, opacity: 1 }}
              className="rounded-[40px] bg-card/90 border border-border dark:bg-white/5 dark:border-white/10 p-10 flex flex-col relative overflow-hidden"
            >
              <div className="relative z-10">
                <h3 className="text-2xl font-black text-white italic mb-2">Status Distribution</h3>
                <p className="text-muted-foreground dark:text-white/30 font-bold uppercase tracking-widest text-[10px] mb-10">Event cycle breakdown</p>
                
                <div className="space-y-4">
                   {([
                     ["Published", statusCounts?.published],
                     ["Draft", statusCounts?.draft],
                     ["Finished", statusCounts?.completed],
                     ["Cancelled", statusCounts?.cancelled],
                   ] as const).map(([status, count], i) => (
                     <div key={status} className="flex items-center justify-between p-5 rounded-2xl bg-muted/40 border border-border dark:bg-white/3 dark:border-white/5 transition-colors cursor-default">
                        <div className="flex items-center gap-4">
                           <div className={cn("h-3 w-3 rounded-full shadow-lg", i === 0 ? "bg-green-400" : i === 1 ? "bg-amber-400" : i === 2 ? "bg-slate-400" : "bg-red-400")} />
                           <span className="font-black text-foreground/80 dark:text-white/80 italic text-sm">{status}</span>
                        </div>
                        <span className="font-black text-foreground dark:text-white italic">{count ?? "—"}</span>
                     </div>
                   ))}
                </div>
              </div>
            </motion.div>
          </div>
        </TabsContent>

        <TabsContent value="revenue" className="mt-0 outline-none">
          <div className="grid gap-10 lg:grid-cols-2">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="rounded-[40px] bg-linear-to-br from-primary/15 to-transparent border border-primary/30 p-12 relative overflow-hidden h-fit"
            >
              <div className="relative z-10 text-center py-6">
                <div className="mx-auto h-16 w-16 rounded-3xl bg-primary shadow-2xl shadow-primary/40 flex items-center justify-center mb-8">
                   <DollarSign className="h-8 w-8 text-white" />
                </div>
                <h3 className="text-muted-foreground font-black uppercase tracking-[0.2em] text-[10px] mb-4 text-center">Total sales (paid orders)</h3>
                <h2 className="text-5xl font-black text-foreground dark:text-white tracking-tighter mb-10 text-center">
                  {formatAmount(orderStats?.revenue ?? 0, "BHD")}
                </h2>

                <div className="grid grid-cols-3 gap-6 pt-10 border-t border-border">
                   <div>
                      <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mb-1">Orders</p>
                      <p className="text-lg font-black text-foreground dark:text-white">{orderStats?.totalOrders ?? 0}</p>
                   </div>
                   <div>
                      <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mb-1">Tickets</p>
                      <p className="text-lg font-black text-foreground dark:text-white">{orderStats?.ticketsSold ?? 0}</p>
                   </div>
                   <div>
                      <p className="text-[9px] font-black text-muted-foreground uppercase tracking-widest mb-1">Average order</p>
                      <p className="text-lg font-black text-foreground dark:text-white">
                        {formatAmount(orderStats?.totalOrders ? Math.round(orderStats.revenue / orderStats.totalOrders) : 0, "BHD")}
                      </p>
                   </div>
                </div>
              </div>
            </motion.div>

            <motion.div
              initial={{ y: 20, opacity: 0 }}
              whileInView={{ y: 0, opacity: 1 }}
              className="rounded-[40px] bg-card/90 border border-border dark:bg-white/5 dark:border-white/10 p-10 flex flex-col gap-6"
            >
              <div>
                <h3 className="text-2xl font-black text-foreground dark:text-white mb-1">Recent sales</h3>
                <p className="text-muted-foreground text-sm">Paid orders, Bahrain time.</p>
              </div>
              {[
                { label: "Today", data: sales?.today },
                { label: "Last 7 days", data: sales?.week },
              ].map((period) => (
                <div key={period.label} className="flex items-center justify-between rounded-2xl bg-muted/40 border border-border p-5">
                  <div>
                    <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">{period.label}</p>
                    <p className="text-2xl font-black text-foreground dark:text-white">{formatAmount(period.data?.revenue ?? 0, "BHD")}</p>
                  </div>
                  <p className="text-sm text-muted-foreground text-right">
                    {period.data?.tickets ?? 0} tickets<br />{period.data?.orders ?? 0} orders
                  </p>
                </div>
              ))}
              <Link href="/dashboard/orders" className="w-full">
                <Button className="h-14 w-full rounded-2xl font-black">See all orders</Button>
              </Link>
            </motion.div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
