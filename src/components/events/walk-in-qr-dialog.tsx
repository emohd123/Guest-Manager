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
  coverImageUrl?: string | null;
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
export function WalkInQrDialog({ open, onOpenChange, companySlug, eventSlug, eventTitle, coverImageUrl }: WalkInQrDialogProps) {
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
    const title = escapeHtml(eventTitle);
    const cover = coverImageUrl && /^https?:\/\//i.test(coverImageUrl) ? escapeHtml(coverImageUrl) : "";
    // A4 poster: the event picture and the QR, in the iTicket colours.
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title} - Walk-in QR</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; height: 100%; }
  body { font-family: system-ui, -apple-system, "Segoe UI", Arial, sans-serif; color: #fff; }
  .page { width: 210mm; height: 297mm; margin: 0 auto; overflow: hidden; position: relative;
    background: radial-gradient(circle at 15% 10%, rgba(219,39,119,.45), transparent 45%), radial-gradient(circle at 90% 85%, rgba(37,99,235,.55), transparent 50%), linear-gradient(160deg, #1e1b4b, #4c1d95 55%, #111827);
    display: flex; flex-direction: column; align-items: center; padding: 14mm 14mm 12mm; }
  .cover { width: 100%; height: 125mm; border-radius: 9mm; overflow: hidden; box-shadow: 0 6mm 14mm rgba(0,0,0,.45); border: 1mm solid rgba(255,255,255,.18); }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .page.nopic { justify-content: center; }
  .card { margin-top: -14mm; position: relative; background: #fff; border-radius: 9mm; padding: 7mm; box-shadow: 0 8mm 18mm rgba(0,0,0,.5); }
  .card img { width: 100mm; height: 100mm; display: block; }
  .page.nopic .card { margin-top: 0; }
  .page.nopic .card img { width: 125mm; height: 125mm; }
  .scan { margin-top: 9mm; font-size: 30px; font-weight: 900; letter-spacing: .02em; text-align: center; }
  .scan-ar { margin-top: 2mm; font-size: 26px; font-weight: 700; direction: rtl; opacity: .9; }
  .bar { margin-top: 6mm; width: 60mm; height: 1.6mm; border-radius: 1mm; background: linear-gradient(90deg, #2563eb, #7c3aed 50%, #db2777); }
  .brand { position: absolute; bottom: 9mm; font-size: 15px; font-weight: 800; letter-spacing: .25em; opacity: .75; }
  @media screen { body { background: #e4e4e7; } .page { margin: 16px auto; box-shadow: 0 10px 40px rgba(0,0,0,.3); } }
</style></head><body><div class="page${cover ? "" : " nopic"}">
  ${cover ? `<div class="cover"><img src="${cover}" alt="" /></div>` : ""}
  <div class="card"><img src="${qr}" alt="QR code" /></div>
  <div class="scan">Scan to buy your ticket</div>
  <div class="scan-ar">امسح الرمز لشراء تذكرتك</div>
  <div class="bar"></div>
  <div class="brand">iTICKET</div>
</div><script>
  // Print once the pictures have loaded (or after a few seconds anyway).
  var done = false;
  function go() { if (done) return; done = true; setTimeout(function () { window.print(); }, 200); }
  window.onload = function () {
    var imgs = Array.prototype.slice.call(document.images);
    var left = imgs.filter(function (img) { return !img.complete; }).length;
    if (!left) return go();
    imgs.forEach(function (img) { if (!img.complete) { img.onload = img.onerror = function () { if (--left <= 0) go(); }; } });
    setTimeout(go, 4000);
  };
</script></body></html>`;
    // Open the poster from a blob page so the event picture loads normally.
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const win = window.open(url, "_blank", "width=820,height=1100");
    if (!win) toast.error("Allow pop-ups to print the poster");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, [qr, eventTitle, coverImageUrl]);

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
