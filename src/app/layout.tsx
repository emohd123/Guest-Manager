import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Arabic } from "next/font/google";
import { ThemeProvider } from "@/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { getAppUrlObject } from "@/lib/app-urls";
import { AppEmbedBridge } from "@/components/layout/app-embed-bridge";
import { ProblemReporter } from "@/components/layout/problem-reporter";
import "./globals.css";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800", "900"],
});

const arabic = Noto_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
  display: "swap",
  // Browsers fetch it when a page shows Arabic, so English visitors skip the 160 KB file.
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: getAppUrlObject(),
  title: {
    default: "iTicket Bahrain - Events, Tickets & Managed Event Services",
    template: "%s | iTicket",
  },
  description:
    "Discover Bahrain events, buy tickets, manage QR passes, and work with iTicket for ticketing, check-in, staffing, and managed event operations.",
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  verification: {
    google: "u6OCoR8DLZUevl4H2kSCW7NM4NAMegH14tza8slHfto",
  },
};

/** Light UI + a light browser chrome colour, so mobile browsers don't
 *  auto-darken the marketing pages. */
export const viewport: Viewport = {
  colorScheme: "only light",
  themeColor: "#f6f7fb",
};

/**
 * Runs before the first paint. Arabic pages get the right direction, so they don't jump from left to right.
 * A visitor who chose Arabic before goes straight to the Arabic address of a public page, so English doesn't show first.
 */
const setLanguageBeforePaint = `try{var q=new URLSearchParams(location.search),l=q.get("locale");if(l==="ar"){document.documentElement.lang="ar";document.documentElement.dir="rtl"}else if(!l&&!/^\\/(dashboard|login|signup|forgot-password|checkout|checkin|staff-|rsvp|w\\/|auth)/.test(location.pathname)&&localStorage.getItem("iticket-locale")==="ar"){q.set("locale","ar");location.replace(location.pathname+"?"+q+location.hash)}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: setLanguageBeforePaint }} />
      </head>
      <body className={`${inter.variable} ${arabic.variable} font-sans antialiased`}>
        <ThemeProvider>
          {children}
          <Toaster />
          <AppEmbedBridge />
          <ProblemReporter />
        </ThemeProvider>
      </body>
    </html>
  );
}
