import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Event services",
  description: "Ticketing, check-in and event staff for events in Bahrain.",
};

/** Built per request, so the language in the address is known and the text shows before any script loads. */
export default async function ServicesLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
