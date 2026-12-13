"use client";

import { use, useMemo, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { EventReportView, type ReportDownloadKind } from "@/components/reports/event-report-view";
import { buildPrintableReport } from "@/components/reports/printable-report";

/** Saves a file the server built, with a BOM on CSVs so Excel shows Arabic names correctly. */
function saveFile(payload: { filename: string; contentType: string; csv?: string; base64?: string }) {
  let blob: Blob;
  if (payload.base64) {
    const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0));
    blob = new Blob([bytes], { type: payload.contentType });
  } else {
    blob = new Blob(["﻿", payload.csv ?? ""], { type: `${payload.contentType};charset=utf-8` });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = payload.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function ReportsPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const utils = trpc.useUtils();
  const [downloading, setDownloading] = useState<ReportDownloadKind | null>(null);
  const report = trpc.reports.eventSummary.useQuery({ eventId });
  const checkins = trpc.reports.checkInSummary.useQuery({ eventId });
  const roster = trpc.reports.attendeeRoster.useQuery({ eventId });

  const arrivals = useMemo(
    () =>
      (checkins.data?.arrivalsTimeSeries ?? []).map((point) => ({
        time: point.hour ? format(new Date(String(point.hour)), "MMM d, h a") : "",
        Success: point.success,
        Failure: point.failure,
      })),
    [checkins.data],
  );

  async function download(kind: ReportDownloadKind) {
    setDownloading(kind);
    try {
      const input = { eventId };
      const payload =
        kind === "full" ? await utils.reports.exportFullReport.fetch(input)
        : kind === "orders" ? await utils.reports.exportOrdersCsv.fetch(input)
        : kind === "tickets" ? await utils.reports.exportTicketsCsv.fetch(input)
        : kind === "guests" ? await utils.reports.exportAttendeeRosterCsv.fetch(input)
        : kind === "checkins" ? await utils.reports.exportCheckinsCsv.fetch(input)
        : kind === "noShows" ? await utils.reports.exportNoShowsCsv.fetch(input)
        : await utils.reports.exportArrivalsCsv.fetch(input);
      saveFile(payload);
      toast.success("Download started");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Download failed");
    } finally {
      setDownloading(null);
    }
  }

  function printReport() {
    if (!report.data) {
      toast.error("The report is still loading");
      return;
    }
    const printWindow = window.open("", "_blank", "width=1100,height=900");
    if (!printWindow) {
      toast.error("Popup blocked. Allow popups to print the report.");
      return;
    }
    printWindow.document.write(buildPrintableReport(report.data, checkins.data?.checkinsByTicketType ?? [], roster.data ?? []));
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  return (
    <EventReportView
      data={report.data}
      isLoading={report.isLoading}
      error={report.error?.message ?? null}
      checkinsByTicketType={checkins.data?.checkinsByTicketType ?? []}
      arrivals={arrivals}
      roster={roster.data ?? []}
      rosterLoading={roster.isLoading}
      downloading={downloading}
      onDownload={download}
      onPrint={printReport}
    />
  );
}
