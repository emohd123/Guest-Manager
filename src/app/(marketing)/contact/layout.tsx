import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Get in touch with the iTicket team in Bahrain about tickets, events and event services.",
};

/** Built per request, so the language in the address is known and the text shows before any script loads. */
export default async function ContactLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
