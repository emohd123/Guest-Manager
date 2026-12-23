import { MarketplaceClient } from "@/components/marketplace/marketplace-client";
import { normalizeLocale } from "@/lib/marketplace";
import { searchHref } from "@/lib/discovery-filters";
import { discoverEvents, whatsOnGuide } from "@/server/public-events";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

type HomePageProps = {
  searchParams: Promise<{
    locale?: string;
    q?: string;
  }>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const locale = normalizeLocale(params.locale);
  // Searching moved to its own page. Old links to a search on the home page still work.
  if (params.q?.trim()) redirect(searchHref(locale, {}, params.q));
  const [data, guide] = await Promise.all([discoverEvents(locale, 24), whatsOnGuide()]);
  return <MarketplaceClient data={data} guide={guide} locale={locale} />;
}
