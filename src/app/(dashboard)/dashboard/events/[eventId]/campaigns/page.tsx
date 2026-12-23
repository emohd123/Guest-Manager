import { redirect } from "next/navigation";

// This page was never finished (its buttons did nothing), so it is hidden
// from the menu. Old links go back to the event overview.
export default async function UnfinishedEventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  redirect(`/dashboard/events/${eventId}`);
}
