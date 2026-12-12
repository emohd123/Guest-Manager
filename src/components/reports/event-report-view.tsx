"use client";

import type { inferRouterOutputs } from "@trpc/server";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  BadgeDollarSign,
  CalendarDays,
  CreditCard,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  ScanLine,
  ShoppingBag,
  Ticket,
  UserCheck,
  UserX,
} from "lucide-react";
import type { AppRouter } from "@/server/trpc/router";
import { formatAmount } from "@/lib/marketplace";
import { parseDbTimestamp } from "@/lib/timezones";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Outputs = inferRouterOutputs<AppRouter>;
export type EventReportData = Outputs["reports"]["eventSummary"];
export type CheckinsByTicketType = Outputs["reports"]["checkInSummary"]["checkinsByTicketType"];
export type AttendeeRoster = Outputs["reports"]["attendeeRoster"];
export type ReportDownloadKind = "full" | "orders" | "tickets" | "guests" | "checkins" | "noShows" | "arrivals";

const LIST_DOWNLOADS: Array<{ kind: ReportDownloadKind; label: string }> = [
  { kind: "orders", label: "Orders & payments" },
  { kind: "tickets", label: "Tickets" },
  { kind: "guests", label: "Guest list" },
  { kind: "checkins", label: "Checked in" },
  { kind: "noShows", label: "No-shows" },
  { kind: "arrivals", label: "Scan log" },
];

const eventDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function EventReportView({
  data,
  isLoading,
  error,
  checkinsByTicketType,
  arrivals,
  roster,
  rosterLoading,
  downloading,
  onDownload,
  onPrint,
}: {
  data: EventReportData | undefined;
  isLoading: boolean;
  error: string | null;
  checkinsByTicketType: CheckinsByTicketType;
  arrivals: Array<{ time: string; Success: number; Failure: number }>;
  roster: AttendeeRoster;
  rosterLoading: boolean;
  downloading: ReportDownloadKind | null;
  onDownload: (kind: ReportDownloadKind) => void;
  onPrint: () => void;
}) {
  if (error) {
    return <div className="theme-panel p-8 text-sm text-muted-foreground">We couldn&apos;t load this report: {error}</div>;
  }
  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-3xl bg-muted/60 animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="h-32 rounded-3xl bg-muted/60 animate-pulse" />)}
        </div>
      </div>
    );
  }

  const { summary: s } = data;
  const money = (value: number) => formatAmount(value, s.currency);
  const salesChart = data.salesByDay.map((row) => ({
    day: shortDay.format(new Date(`${row.day}T00:00:00Z`)),
    Revenue: Number((row.revenue / 100).toFixed(3)),
    Tickets: row.tickets,
  }));
  const startsAt = parseDbTimestamp(data.event.startsAt);

  return (
    <div className="space-y-8 pb-16">
      {/* Header */}
      <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.24em] text-primary">Event report</p>
          <h1 className="mt-2 truncate text-3xl font-black tracking-tight text-foreground md:text-4xl">{data.event.title}</h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarDays className="h-4 w-4" />
            {Number.isNaN(startsAt.getTime()) ? "Date not set" : eventDate.format(startsAt)}
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold capitalize text-foreground">{data.event.status}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onDownload("full")} disabled={downloading !== null} className="h-11 gap-2 rounded-xl px-5 font-bold">
            {downloading === "full" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            Download full report (Excel)
          </Button>
          <Button variant="outline" onClick={onPrint} className="h-11 gap-2 rounded-xl px-5 font-bold">
            <Printer className="h-4 w-4" />
            Print / save as PDF
          </Button>
        </div>
      </div>

      {/* Key numbers */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3">
        <Kpi icon={BadgeDollarSign} label="Total revenue" value={money(s.revenue)} note={s.discounts ? `${money(s.discounts)} in discounts` : `Average order ${money(s.averageOrder)}`} tone="primary" />
        <Kpi icon={Ticket} label="Tickets sold" value={`${s.ticketsSold.toLocaleString()}${s.capacity ? ` / ${s.capacity.toLocaleString()}` : ""}`} note={s.capacity ? `${s.sellThrough}% sold` : `${s.ticketsIssued.toLocaleString()} tickets issued in total`} progress={s.capacity ? s.sellThrough : undefined} />
        <Kpi icon={ShoppingBag} label="Paid orders" value={s.ordersCompleted.toLocaleString()} note={[s.ordersPending ? `${s.ordersPending} pending` : null, s.ordersCancelled ? `${s.ordersCancelled} cancelled` : null, s.ordersRefunded ? `${s.ordersRefunded} refunded` : null].filter(Boolean).join(" · ") || "No pending or cancelled orders"} />
        <Kpi icon={UserCheck} label="Checked in" value={s.checkedIn.toLocaleString()} note={`${s.attendanceRate}% attendance`} progress={s.attendanceRate} tone="green" />
        <Kpi icon={UserX} label="Not arrived yet" value={s.notArrived.toLocaleString()} note={s.noShows ? `${s.noShows} marked as no-show` : `${s.guests.toLocaleString()} guests on the list`} />
        <Kpi icon={ScanLine} label="Scans at the door" value={s.scans.toLocaleString()} note={s.invalidScans ? `${s.invalidScans} rejected scans` : "No rejected scans"} />
      </div>

      {/* Downloads */}
      <section className="theme-panel p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-black text-foreground">Download a single list</h2>
            <p className="text-sm text-muted-foreground">The full Excel report already has all of these as separate sheets.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {LIST_DOWNLOADS.map((item) => (
              <Button key={item.kind} variant="outline" size="sm" disabled={downloading !== null} onClick={() => onDownload(item.kind)} className="h-9 gap-2 rounded-lg">
                {downloading === item.kind ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      </section>

      {/* Sales over time */}
      <section className="theme-panel p-6">
        <SectionTitle title="Sales by day" sub="Paid orders, Bahrain time" />
        {salesChart.length === 0 ? (
          <Empty text="No paid orders yet" />
        ) : (
          <div className="mt-4 h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesChart} margin={{ top: 10, right: 0, left: -10, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tickMargin={10} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tickMargin={8} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} formatter={(value, name) => (name === "Revenue" ? `${s.currency} ${Number(value).toFixed(3)}` : value)} />
                <Bar dataKey="Revenue" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-5">
        {/* Ticket types */}
        <section className="theme-panel overflow-hidden xl:col-span-3">
          <div className="p-6 pb-3"><SectionTitle title="Sales by ticket type" /></div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket type</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Sold</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Checked in</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.byTicketType.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No ticket types yet</TableCell></TableRow>
                ) : data.byTicketType.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-semibold">{row.name}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{money(row.price)}</TableCell>
                    <TableCell className="text-right">{row.sold}{row.capacity ? <span className="text-muted-foreground"> / {row.capacity}</span> : null}</TableCell>
                    <TableCell className="text-right font-semibold">{money(row.revenue)}</TableCell>
                    <TableCell className="text-right">{row.checkedIn} <span className="text-muted-foreground">({row.arrivedPct}%)</span></TableCell>
                  </TableRow>
                ))}
                {data.byTicketType.length > 0 ? (
                  <TableRow className="bg-muted/40 font-bold">
                    <TableCell>Total</TableCell>
                    <TableCell />
                    <TableCell className="text-right">{s.ticketsSold}</TableCell>
                    <TableCell className="text-right">{money(data.byTicketType.reduce((sum, row) => sum + row.revenue, 0))}</TableCell>
                    <TableCell className="text-right">{data.byTicketType.reduce((sum, row) => sum + row.checkedIn, 0)}</TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
        </section>

        {/* Payments */}
        <section className="theme-panel overflow-hidden xl:col-span-2">
          <div className="p-6 pb-3"><SectionTitle title="Payments" sub="Paid orders by payment method" /></div>
          {data.byPaymentMethod.length === 0 ? (
            <div className="px-6 pb-6"><Empty text="No payments yet" /></div>
          ) : (
            <div className="space-y-4 px-6 pb-6">
              {data.byPaymentMethod.map((row) => {
                const share = s.revenue > 0 ? Math.round((row.amount / s.revenue) * 100) : 0;
                return (
                  <div key={row.label}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 font-semibold"><CreditCard className="h-4 w-4 text-primary" />{row.label}</span>
                      <span className="font-bold">{money(row.amount)}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} /></div>
                    <p className="mt-1 text-xs text-muted-foreground">{row.orders} order{row.orders === 1 ? "" : "s"} · {share}% of revenue</p>
                  </div>
                );
              })}
              <div className="grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Service fees</p><p className="font-bold">{money(s.fees)}</p></div>
                <div><p className="text-xs text-muted-foreground">Refunded</p><p className="font-bold">{money(s.refunded)}</p></div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Check-ins */}
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="theme-panel overflow-hidden">
          <div className="p-6 pb-3"><SectionTitle title="Check-ins by ticket type" /></div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket type</TableHead>
                  <TableHead className="text-right">Checked in</TableHead>
                  <TableHead className="text-right">No-show</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Arrived</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checkinsByTicketType.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No tickets yet</TableCell></TableRow>
                ) : checkinsByTicketType.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-semibold">{row.name}</TableCell>
                    <TableCell className={cn("text-right font-semibold", row.checkedIn > 0 ? "text-green-600" : "text-muted-foreground")}>{row.checkedIn}</TableCell>
                    <TableCell className={cn("text-right", row.noShow > 0 ? "text-red-500" : "text-muted-foreground")}>{row.noShow}</TableCell>
                    <TableCell className="text-right">{row.total}</TableCell>
                    <TableCell className="text-right">{row.arrivedPct}%</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>

        <section className="theme-panel p-6">
          <SectionTitle title="Arrivals by hour" sub="Accepted and rejected scans" />
          {arrivals.length === 0 ? (
            <Empty text="No arrivals recorded yet" />
          ) : (
            <div className="mt-4 h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={arrivals} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
                  <XAxis dataKey="time" axisLine={false} tickLine={false} tickMargin={10} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis axisLine={false} tickLine={false} allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Success" name="Accepted" stackId="a" fill="#22c55e" maxBarSize={40} />
                  <Bar dataKey="Failure" name="Rejected" stackId="a" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Attendee list */}
      <section className="theme-panel overflow-hidden">
        <div className="flex items-center justify-between gap-4 p-6 pb-3">
          <SectionTitle title="Attendee list" sub={`${roster.length.toLocaleString()} guests`} />
          <Button variant="outline" size="sm" disabled={downloading !== null} onClick={() => onDownload("guests")} className="h-9 gap-2 rounded-lg">
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
        </div>
        <div className="max-h-[520px] overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Guest name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Seat / table</TableHead>
                <TableHead>Confirmation</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rosterLoading ? (
                <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Loading attendees…</TableCell></TableRow>
              ) : roster.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">No attendees yet</TableCell></TableRow>
              ) : roster.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-semibold">{row.guestName}</TableCell>
                  <TableCell className="capitalize">{row.currentState}</TableCell>
                  <TableCell className="text-muted-foreground">{row.allocation}</TableCell>
                  <TableCell className="text-muted-foreground">{row.confirmation}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  note,
  progress,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  note: string;
  progress?: number;
  tone?: "primary" | "green";
}) {
  return (
    <div className="theme-panel min-w-0 p-4 md:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground md:text-xs">{label}</p>
        <span className={cn("hidden h-9 w-9 shrink-0 sm:flex items-center justify-center rounded-xl", tone === "green" ? "bg-green-500/10 text-green-600" : "bg-primary/10 text-primary")}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <p className={cn("mt-2 break-words text-lg font-black tracking-tight sm:text-2xl md:mt-3 md:text-3xl", tone === "primary" ? "text-primary" : "text-foreground")}>{value}</p>
      {progress !== undefined ? (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", tone === "green" ? "bg-green-500" : "bg-primary")} style={{ width: `${Math.min(progress, 100)}%` }} />
        </div>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div>
      <h2 className="text-base font-black text-foreground">{title}</h2>
      {sub ? <p className="text-xs text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="mt-4 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{text}</div>;
}
