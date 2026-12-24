/**
 * Organizer accounts are "limited" accounts (scoped to one customer company)
 * that also carry this permission. They can create and run their own events,
 * but never see other organizers' events or the platform admin areas.
 * Stored this way so no database change is needed.
 */
export const ORGANIZER_PERMISSION = "organizer";

export function isOrganizerAccess(dashboardAccess: string | null | undefined, permissions: unknown) {
  return dashboardAccess === "limited" && Array.isArray(permissions) && permissions.includes(ORGANIZER_PERMISSION);
}

/**
 * Someone the organizer added to help run their events, such as a hostess.
 * They see and do the same as the organizer, but can't change the team.
 */
export const TEAM_MEMBER_PERMISSION = "organizer_team";

export function isOrganizerTeamMember(dashboardAccess: string | null | undefined, permissions: unknown) {
  return isOrganizerAccess(dashboardAccess, permissions) && (permissions as string[]).includes(TEAM_MEMBER_PERMISSION);
}

/** Event pages an organizer may open (all the pages for running their own event). */
export function organizerEventRoutes(eventId: string) {
  return [
    "", "/guests", "/seating", "/sessions", "/orders", "/tickets", "/promotions",
    "/check-in", "/reports", "/design", "/settings", "/devices",
  ].map((suffix) => `/dashboard/events/${eventId}${suffix}`);
}

/** Event pages a read-only client account may open. */
export function clientEventRoutes(eventId: string) {
  return ["", "/guests", "/check-in", "/reports", "/orders"].map((suffix) => `/dashboard/events/${eventId}${suffix}`);
}

/** null means every page. */
export function allowedEventRoutes(eventId: string, access: { scoped?: boolean; organizer?: boolean; readOnly?: boolean } | undefined) {
  if (!access?.scoped && !access?.readOnly) return null;
  return access.organizer ? organizerEventRoutes(eventId) : clientEventRoutes(eventId);
}
