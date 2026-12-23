import "server-only";
import { cache } from "react";
import { createTRPCContext } from "@/server/trpc";
import { appRouter } from "@/server/trpc/router";

/** Everything the public event page needs first, read once per request with the visitor's own access. */
async function read(companySlug: string, eventSlug: string) {
  const caller = appRouter.createCaller(await createTRPCContext());
  const readAt = Date.now();
  const event = await caller.events.getBySlug({ companySlug, eventSlug });
  if (!event) return { readAt, event };
  // Only the event itself is needed to show the page; the browser asks again for anything missing here.
  const missing = () => undefined;
  const [ticketTypes, experience, related] = await Promise.all([
    caller.ticketTypes.listPublic({ eventId: event.id }).catch(missing),
    caller.eventExperience.publicSummary({ eventId: event.id }).catch(missing),
    event.categoryId ? caller.events.relatedByCategory({ categoryId: event.categoryId, excludeEventId: event.id, limit: 3 }).catch(missing) : undefined,
  ]);
  return { readAt, event, ticketTypes, experience, related };
}

export type PublicEventData = Awaited<ReturnType<typeof read>>;

export const readPublicEvent = cache(async (companySlug: string, eventSlug: string): Promise<PublicEventData | null> => {
  try {
    return await read(companySlug, eventSlug);
  } catch (error) {
    console.error("[event page] could not read the event on the server", error);
    return null;
  }
});
