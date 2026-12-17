"use client";

import { use } from "react";
import { SeatingMapMaker } from "@/components/seating/SeatingMapMaker";

export default function SeatingPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  return <SeatingMapMaker eventId={eventId} />;
}
