"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc/client";
import { formatAmount } from "@/lib/marketplace";
import { motion } from "framer-motion";
import {
  Ticket,
  Plus,
  ShoppingCart,
  ScanLine,
  QrCode,
  FileText,
  Smartphone,
  DollarSign,
  Hash,
  ExternalLink,
  ChevronRight,
  Zap
} from "lucide-react";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";

export default function TicketsPage() {
  const { data, isLoading } = trpc.ticketTypes.listAll.useQuery();
  const { data: orderStats } = trpc.orders.stats.useQuery({});
  const { data: eventStats } = trpc.events.stats.useQuery();

  const ticketTypeList = data?.ticketTypes ?? [];
  const totalTypes = data?.total ?? 0;
  const totalSold = orderStats?.ticketsSold ?? 0;

  const quickStats = [
    { label: "Ticket Types", value: isLoading ? "-" : totalTypes.toString(), icon: Ticket, sub: "Across all events", delay: 0 },
    { label: "Tickets Sold", value: isLoading ? "-" : totalSold.toString(), icon: Hash, sub: "Paid orders", delay: 0.1 },
    { label: "Orders", value: (orderStats?.totalOrders ?? 0).toString(), icon: ShoppingCart, sub: "Paid orders", delay: 0.2 },
    { label: "Check-ins", value: (eventStats?.totalCheckIns ?? 0).toString(), icon: ScanLine, sub: "Guests scanned in", delay: 0.3 },
  ];


  return (
    <div className="space-y-12 pb-20 px-2">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <motion.div
           initial={{ x: -20, opacity: 0 }}
           animate={{ x: 0, opacity: 1 }}
        >
          <h1 className="text-4xl font-black text-foreground dark:text-white italic tracking-tighter uppercase">Ticket Center</h1>
          <p className="text-muted-foreground dark:text-white/40 font-bold uppercase tracking-[0.2em] text-[10px] mt-2">
            Ticket types across your events, and scanning
          </p>
        </motion.div>
        <Link href="/dashboard/events">
          <Button className="h-14 px-8 rounded-2xl bg-primary text-white font-black text-base shadow-2xl shadow-primary/20 transition-all hover:scale-[1.05] active:scale-95 italic flex gap-3">
            <Plus className="h-6 w-6" />
            View Events
          </Button>
        </Link>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {quickStats.map((stat) => (
          <motion.div
            key={stat.label}
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: stat.delay }}
            className="group relative overflow-hidden rounded-[32px] bg-card/90 dark:bg-white/5 border border-border dark:border-white/10 p-8 transition-all hover:bg-muted/60 dark:hover:bg-white/8"
          >
            <div className="relative z-10">
              <div className="p-3 w-fit rounded-2xl bg-primary/10 text-primary mb-6 group-hover:scale-110 transition-transform duration-500">
                <stat.icon className="h-6 w-6" />
              </div>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground dark:text-white/30 mb-1">{stat.label}</p>
              <h2 className="text-3xl font-black text-foreground dark:text-white italic tracking-tight">{stat.value}</h2>
              <p className="text-[10px] font-bold text-muted-foreground/70 dark:text-white/10 uppercase tracking-tighter mt-4">{stat.sub}</p>
            </div>
          </motion.div>
        ))}
      </div>

      <Tabs defaultValue="tickets" className="space-y-10">
        <TabsList className="bg-card/90 dark:bg-white/5 border border-border dark:border-white/10 p-1 rounded-2xl h-auto w-fit">
          <TabsTrigger value="tickets" className="rounded-xl px-8 py-3 font-black text-xs uppercase tracking-widest data-[state=active]:bg-primary data-[state=active]:text-white transition-all italic">Catalog</TabsTrigger>
          <TabsTrigger value="scanner" className="rounded-xl px-8 py-3 font-black text-xs uppercase tracking-widest data-[state=active]:bg-primary data-[state=active]:text-white transition-all italic">Scanner</TabsTrigger>
        </TabsList>

        <TabsContent value="tickets" className="mt-0 outline-none">
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-[40px] bg-card/90 dark:bg-white/5 border border-border dark:border-white/10 overflow-hidden"
          >
            <div className="p-8 border-b border-border dark:border-white/5 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-black text-foreground dark:text-white italic leading-none mb-2">Ticket Catalog</h3>
                <p className="text-muted-foreground dark:text-white/30 text-[10px] font-bold uppercase tracking-widest">Active ticket types</p>
              </div>
            </div>
            
            <div className="p-4">
              {isLoading ? (
                <div className="space-y-4 p-4">
                  {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-3xl bg-muted dark:bg-white/5" />)}
                </div>
              ) : ticketTypeList.length === 0 ? (
                <div className="p-20 text-center space-y-6">
                  <div className="h-20 w-20 rounded-[32px] bg-muted dark:bg-white/5 border border-border dark:border-white/10 flex items-center justify-center mx-auto text-muted-foreground/40 dark:text-white/10">
                    <Ticket className="h-10 w-10" />
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-lg font-black text-foreground dark:text-white italic uppercase tracking-tighter">No Ticket Types Yet</h4>
                    <p className="text-muted-foreground/70 dark:text-white/20 text-[10px] font-bold uppercase tracking-widest">Create ticket tiers inside an event to get started</p>
                  </div>
                  <Link href="/dashboard/events">
                    <Button className="rounded-2xl bg-card dark:bg-white/10 hover:bg-primary text-foreground dark:text-white border border-border dark:border-white/10 font-black italic uppercase tracking-widest px-8 transition-all">
                      Configure Events
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {ticketTypeList.map((tt, i) => (
                    <motion.div 
                      key={tt.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="group flex flex-col sm:flex-row items-start sm:items-center justify-between p-6 rounded-[32px] bg-card/70 dark:bg-white/3 border border-border dark:border-white/5 hover:bg-muted/60 dark:hover:bg-white/8 transition-all gap-6"
                    >
                      <div className="flex items-center gap-6">
                        <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                          <Ticket className="h-7 w-7" />
                        </div>
                        <div>
                          <div className="flex items-center gap-3 mb-1">
                            <p className="font-black text-foreground dark:text-white text-lg italic tracking-tighter leading-none">{tt.name}</p>
                            <Badge className="bg-muted dark:bg-white/10 text-muted-foreground dark:text-white/40 border-none font-black text-[9px] uppercase tracking-widest px-3 italic">
                              {tt.status}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                            {tt.eventTitle && (
                              <span className="text-[10px] font-black text-muted-foreground/70 dark:text-white/20 uppercase tracking-widest flex items-center gap-2">
                                <Zap className="h-3 w-3 text-primary" />
                                {tt.eventTitle}
                              </span>
                            )}
                            <span className="text-[10px] font-black text-muted-foreground/70 dark:text-white/20 uppercase tracking-widest flex items-center gap-2">
                              <DollarSign className="h-3 w-3" />
                              {(tt.price ?? 0) === 0 ? "FREE" : formatAmount(tt.price, (tt as { currency?: string | null }).currency ?? "BHD")}
                            </span>
                            <span className="text-[10px] font-black text-muted-foreground/70 dark:text-white/20 uppercase tracking-widest flex items-center gap-2">
                              <Hash className="h-3 w-3" />
                              {tt.quantitySold ?? 0} / {tt.quantityTotal ?? "INF"} SOLD
                            </span>
                          </div>
                        </div>
                      </div>
                      <Link href={`/dashboard/events/${tt.eventId}`}>
                        <Button variant="ghost" className="h-12 w-12 rounded-2xl p-0 text-muted-foreground/70 dark:text-white/10 hover:text-foreground dark:hover:text-white hover:bg-muted dark:hover:bg-white/5">
                          <ExternalLink className="h-6 w-6" />
                        </Button>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </TabsContent>

        <TabsContent value="scanner" className="mt-0 outline-none">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-[40px] bg-card/90 dark:bg-white/5 border border-border dark:border-white/10 p-16 text-center space-y-10 relative overflow-hidden"
          >
            <div className="relative z-10 space-y-6">
              <div className="h-24 w-24 rounded-[40px] bg-primary/10 flex items-center justify-center mx-auto text-primary shadow-2xl shadow-primary/20 rotate-12">
                <ScanLine className="h-12 w-12" />
              </div>
              <div className="space-y-3">
                <h3 className="text-3xl font-black text-foreground dark:text-white italic tracking-tighter uppercase leading-none">Scanner Setup</h3>
                <p className="max-w-md mx-auto text-[10px] font-bold text-muted-foreground dark:text-white/30 uppercase tracking-[0.2em] leading-relaxed">
                  Connect check-in devices or open the camera scanner for live ticket validation.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
                <Link href="/dashboard/events">
                  <Button className="h-16 px-10 rounded-2xl bg-primary text-white font-black italic uppercase tracking-widest shadow-2xl shadow-primary/20 transition-all hover:scale-[1.05] active:scale-95 flex gap-3">
                    <ScanLine className="h-6 w-6" />
                    Open Check-in
                  </Button>
                </Link>
              </div>
              <p className="text-[9px] font-black text-muted-foreground/70 dark:text-white/10 uppercase tracking-[0.4em] pt-4">Requires camera access</p>
            </div>
            <div className="absolute -left-20 -bottom-20 h-64 w-64 bg-primary/5 rounded-full blur-[100px]" />
          </motion.div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

