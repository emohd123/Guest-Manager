import { getMpgsGatewayUrl } from "@/lib/mpgs";
import CardPayRedirect from "./card-pay-redirect";

export const dynamic = "force-dynamic";

/** Hands the customer over to the Mastercard Gateway hosted payment page. */
export default async function CardPayPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const { session } = await searchParams;
  const sessionId = typeof session === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(session) ? session : null;
  return <CardPayRedirect gatewayUrl={getMpgsGatewayUrl()} sessionId={sessionId} />;
}
