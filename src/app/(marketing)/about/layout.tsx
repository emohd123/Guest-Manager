import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "About iTicket",
  description: "iTicket sells tickets for concerts, comedy, theatre, parties and more across Bahrain.",
};

/** Built per request, so the language in the address is known and the text shows before any script loads. */
export default async function AboutLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
