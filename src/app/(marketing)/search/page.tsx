import { SearchPage } from "@/components/marketplace/search-page";
import { filtersFromParams } from "@/lib/discovery-filters";
import { normalizeLocale } from "@/lib/marketplace";
import { discoverEvents, whatsOnGuide } from "@/server/public-events";

export const dynamic = "force-dynamic";

type SearchRouteProps = {
  searchParams: Promise<{ locale?: string; q?: string; category?: string; day?: string; free?: string; sale?: string }>;
};

export default async function SearchRoute({ searchParams }: SearchRouteProps) {
  const params = await searchParams;
  const locale = normalizeLocale(params.locale);
  const [data, guide] = await Promise.all([discoverEvents(locale, 48), whatsOnGuide()]);
  return <SearchPage events={data.events} guide={guide} locale={locale} initialQuery={params.q?.trim() ?? ""} initialFilters={filtersFromParams(params)} />;
}
