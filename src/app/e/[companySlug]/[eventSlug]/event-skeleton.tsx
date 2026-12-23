import { Skeleton } from "@/components/ui/skeleton";

export function LandingPageSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="grid lg:grid-cols-12 gap-12">
        <div className="lg:col-span-7 space-y-8">
          <Skeleton className="h-6 w-32 rounded-lg" />
          <Skeleton className="h-16 w-3/4 rounded-xl" />
          <div className="flex gap-4">
            <Skeleton className="h-12 w-40 rounded-2xl" />
            <Skeleton className="h-12 w-40 rounded-2xl" />
          </div>
          <Skeleton className="aspect-video w-full rounded-[2.5rem]" />
          <div className="space-y-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        </div>
        <div className="lg:col-span-5">
          <Skeleton className="h-[600px] w-full rounded-[2.5rem]" />
        </div>
      </div>
    </div>
  );
}
