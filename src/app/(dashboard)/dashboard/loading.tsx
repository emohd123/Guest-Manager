/** Shows at once when a menu item is clicked, while the page arrives. */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="h-9 w-56 animate-pulse rounded-lg bg-muted" />
      <div className="h-64 animate-pulse rounded-3xl border border-border bg-card" />
    </div>
  );
}
