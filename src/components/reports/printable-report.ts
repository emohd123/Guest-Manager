import { formatAmount } from "@/lib/marketplace";
import { parseDbTimestamp } from "@/lib/timezones";
import type { AttendeeRoster, CheckinsByTicketType, EventReportData } from "./event-report-view";

const escape = (value: unknown) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", dateStyle: "full", timeStyle: "short" });

function table(headers: string[], rows: Array<Array<unknown>>, rightFrom = 1) {
  if (!rows.length) return `<p class="empty">Nothing recorded yet.</p>`;
  const th = headers.map((h, i) => `<th${i >= rightFrom ? ' class="r"' : ""}>${escape(h)}</th>`).join("");
  const body = rows.map((row) => `<tr>${row.map((cell, i) => `<td${i >= rightFrom ? ' class="r"' : ""}>${escape(cell)}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`;
}

/** A clean, printer-friendly page (or "Save as PDF") of the whole event report. */
export function buildPrintableReport(data: EventReportData, checkins: CheckinsByTicketType, roster: AttendeeRoster) {
  const s = data.summary;
  const money = (value: number) => formatAmount(value, s.currency);
  const start = parseDbTimestamp(data.event.startsAt);
  const tiles = [
    ["Total revenue", money(s.revenue)],
    ["Tickets sold", `${s.ticketsSold}${s.capacity ? ` / ${s.capacity}` : ""}`],
    ["Paid orders", String(s.ordersCompleted)],
    ["Checked in", `${s.checkedIn} (${s.attendanceRate}%)`],
    ["Not arrived", String(s.notArrived)],
    ["Door scans", String(s.scans)],
  ];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escape(data.event.title)} – Event report</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 32px; }
  h1 { margin: 0; font-size: 26px; } h2 { font-size: 16px; margin: 28px 0 8px; }
  .muted { color: #64748b; font-size: 13px; margin: 4px 0 0; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 20px; }
  .tile { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .tile span { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #64748b; }
  .tile b { font-size: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; }
  th { background: #f8fafc; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #475569; }
  .r { text-align: right; } .empty { color: #94a3b8; font-size: 12px; }
  @media print { body { margin: 12mm; } h2 { break-after: avoid; } tr { break-inside: avoid; } }
</style></head><body>
<h1>${escape(data.event.title)}</h1>
<p class="muted">Event report · ${Number.isNaN(start.getTime()) ? "" : escape(when.format(start))} · Created ${escape(when.format(new Date()))} (Bahrain time)</p>
<div class="tiles">${tiles.map(([label, value]) => `<div class="tile"><span>${escape(label)}</span><b>${escape(value)}</b></div>`).join("")}</div>
<h2>Sales by ticket type</h2>
${table(["Ticket type", "Price", "Sold", "Revenue", "Checked in"], data.byTicketType.map((row) => [row.name, money(row.price), row.capacity ? `${row.sold} / ${row.capacity}` : row.sold, money(row.revenue), `${row.checkedIn} (${row.arrivedPct}%)`]))}
<h2>Payments</h2>
${table(["Payment method", "Orders", "Amount"], data.byPaymentMethod.map((row) => [row.label, row.orders, money(row.amount)]))}
<p class="muted">Discounts ${escape(money(s.discounts))} · Service fees ${escape(money(s.fees))} · Refunded ${escape(money(s.refunded))} · Pending orders ${s.ordersPending} · Cancelled ${s.ordersCancelled}</p>
<h2>Sales by day</h2>
${table(["Day", "Orders", "Tickets", "Revenue"], data.salesByDay.map((row) => [row.day, row.orders, row.tickets, money(row.revenue)]))}
<h2>Check-ins by ticket type</h2>
${table(["Ticket type", "Checked in", "No-show", "Total", "Arrived"], checkins.map((row) => [row.name, row.checkedIn, row.noShow, row.total, `${row.arrivedPct}%`]))}
<h2>Attendee list (${roster.length})</h2>
${table(["Guest name", "Status", "Seat / table", "Confirmation"], roster.map((row) => [row.guestName, row.currentState, row.allocation, row.confirmation]), 99)}
</body></html>`;
}
