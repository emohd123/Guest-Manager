import { redirect } from "next/navigation";

// This page was never finished (it said emails were queued, but sent nothing), so it is hidden.
export default function UnfinishedPage() {
  redirect("/dashboard/events");
}
