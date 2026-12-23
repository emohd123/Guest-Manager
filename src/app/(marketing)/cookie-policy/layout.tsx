import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Cookie policy",
  description: "How the iTicket website and app use cookies.",
};

/** Built per request, so the language in the address is known and the text shows before any script loads. */
export default async function CookiePolicyLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
