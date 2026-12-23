import { redirect } from "next/navigation";

// This page was never finished (its buttons did nothing), so it is hidden.
// Promo codes are managed inside each event. Old links go to Events.
export default function UnfinishedPage() {
  redirect("/dashboard/events");
}
