"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, ExternalLink, Printer, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type WalkInQrDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companySlug: string;
  eventSlug: string;
  eventTitle: string;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

const LIVE_SITE = "https://www.iticket.info";

/** The site guests should open: the live domain, or this test link's own address. */
function walkInBaseUrl() {
  if (typeof window === "undefined") return LIVE_SITE;
  const host = window.location.hostname.toLowerCase();
  // The old Vercel address and the bare domain both belong to the live site.
  if (host === "iticket.info" || host.endsWith(".iticket.info") || host === "events-hub-vert.vercel.app") return LIVE_SITE;
  return window.location.origin.replace(/\/$/, "");
}

/** Walk-in QR: guests at the door scan it and buy tickets with just their email. */
export function WalkInQrDialog({ open, onOpenChange, companySlug, eventSlug, eventTitle }: WalkInQrDialogProps) {
  const [qr, setQr] = useState("");
  const base = walkInBaseUrl();
  const link = `${base}/w/${companySlug}/${eventSlug}`;

  useEffect(() => {
    if (!open) return;
    QRCode.toDataURL(link, { width: 1024, margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then(setQr)
      .catch(() => toast.error("Could not make the QR code"));
  }, [open, link]);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  }, [link]);

  const download = useCallback(() => {
    if (!qr) return;
    const anchor = document.createElement("a");
    anchor.href = qr;
    anchor.download = `walk-in-qr-${eventSlug}.png`;
    anchor.click();
  }, [qr, eventSlug]);

  const printPoster = useCallback(() => {
    if (!qr) return;
    const win = window.open("", "_blank", "width=800,height=1000");
    if (!win) {
      toast.error("Allow pop-ups to print the poster");
      return;
    }
    const title = escapeHtml(eventTitle);
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title} – Walk-in tickets</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: system-ui, -apple-system, "Segoe UI", Arial, sans-serif; text-align: center; color: #09090b; margin: 0; }
  .wrap { padding: 24px 16px; }
  img.logo { height: 44px; }
  h1 { font-size: 34px; margin: 22px 0 6px; }
  h2 { font-size: 26px; margin: 0; color: #0e7490; }
  p.ar { font-size: 24px; margin: 6px 0 0; color: #0e7490; direction: rtl; }
  img.qr { width: 360px; height: 360px; margin: 22px auto 10px; display: block; }
  ol { display: inline-block; text-align: left; font-size: 18px; line-height: 1.7; margin: 8px 0; }
  .link { font-size: 14px; color: #52525b; word-break: break-all; margin-top: 12px; }
</style></head><body><div class="wrap">
  <img class="logo" src="${base}/iticket-logo.png" alt="iTicket" />
  <h1>${title}</h1>
  <h2>Scan to buy your ticket</h2>
  <p class="ar">امسح الرمز لشراء تذكرتك</p>
  <img class="qr" src="${qr}" alt="QR code" />
  <ol><li>Scan with your phone camera</li><li>Choose tickets and type your email</li><li>Pay and get your ticket by email</li></ol>
  <div class="link">${escapeHtml(link)}</div>
</div><script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };</script></body></html>`);
    win.document.close();
  }, [qr, eventTitle, base, link]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid-cols-[minmax(0,1fr)] overflow-hidden sm:max-w-md">
        <DialogHeader className="min-w-0">
          <DialogTitle className="flex items-center gap-2"><QrCode className="h-5 w-5 text-primary" /> Walk-in QR</DialogTitle>
          <DialogDescription className="break-words">
            Print this at the door. Guests scan it, choose tickets, type their email and pay. No account needed. Tickets arrive by email.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 justify-center rounded-2xl bg-white p-4">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="Walk-in QR code" className="h-auto w-full max-w-64" />
          ) : (
            <div className="h-64 w-64 animate-pulse rounded-xl bg-zinc-100" />
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2 overflow-hidden rounded-xl border border-border px-3 py-2 text-xs">
          <span className="min-w-0 flex-1 truncate font-mono">{link}</span>
          <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={copyLink}><Copy className="h-4 w-4" /></Button>
          <Button type="button" size="sm" variant="ghost" className="shrink-0" asChild><a href={link} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={download} disabled={!qr}><Download className="mr-2 h-4 w-4" /> Download QR</Button>
          <Button type="button" onClick={printPoster} disabled={!qr}><Printer className="mr-2 h-4 w-4" /> Print poster</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
