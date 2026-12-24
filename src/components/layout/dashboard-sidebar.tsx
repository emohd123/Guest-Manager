"use client";

import { allowedEventRoutes } from "@/lib/dashboard-access";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  CalendarDays,
  Ticket,
  BarChart3,
  Settings,
  ChevronLeft,
  ArrowLeft,
  LogOut,
  LockKeyhole,
  UserPlus,
  Users,
  Armchair,
  ShoppingCart,
  Smartphone,
  ScanLine,
  FileText,
  Mail,
  Upload,
  Paintbrush,
  Tag,
  Bell,
  Compass,
  MessageSquare,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand/brand-mark";
import { BrandWordmark } from "@/components/brand/brand-wordmark";
import { trpc } from "@/lib/trpc/client";

const navigation = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    label: "Events",
    href: "/dashboard/events",
    icon: CalendarDays,
  },
  {
    label: "Orders",
    href: "/dashboard/orders",
    icon: ShoppingCart,
  },
  {
    label: "Customers",
    href: "/dashboard/customers",
    icon: Users,
  },
  {
    label: "Private Conferences",
    href: "/dashboard/private-events",
    icon: LockKeyhole,
  },
  {
    label: "Tickets",
    href: "/dashboard/tickets",
    icon: Ticket,
  },
  {
    label: "Reports",
    href: "/dashboard/reports",
    icon: BarChart3,
  },
  {
    label: "What's on in Bahrain",
    href: "/dashboard/whats-on",
    icon: Compass,
  },
  {
    label: "Messages",
    href: "/dashboard/messages",
    icon: MessageSquare,
  },
  {
    label: "App notifications",
    href: "/dashboard/notifications",
    icon: Bell,
  },
];

const bottomNavigation = [
  {
    label: "Settings",
    href: "/dashboard/settings",
    icon: Settings,
  },
];

const getEventNavigation = (eventId: string) => [
  {
    group: "Event",
    items: [
      { label: "Overview", href: `/dashboard/events/${eventId}`, icon: LayoutDashboard },
      { label: "Attendees", href: `/dashboard/events/${eventId}/guests`, icon: Users },
      { label: "Seating", href: `/dashboard/events/${eventId}/seating`, icon: Armchair },
      { label: "Sessions", href: `/dashboard/events/${eventId}/sessions`, icon: CalendarDays },
    ],
  },
  {
    group: "Ticketing",
    items: [
      { label: "Orders", href: `/dashboard/events/${eventId}/orders`, icon: ShoppingCart },
      { label: "Ticket types", href: `/dashboard/events/${eventId}/tickets`, icon: Ticket },
      { label: "Promo codes", href: `/dashboard/events/${eventId}/promotions`, icon: Tag },
    ],
  },
  {
    group: "Onsite",
    items: [
      { label: "Devices", href: `/dashboard/events/${eventId}/devices`, icon: Smartphone },
      { label: "Arrivals", href: `/dashboard/events/${eventId}/check-in`, icon: ScanLine },
      { label: "Reports & downloads", href: `/dashboard/events/${eventId}/reports`, icon: FileText },
    ],
  },
  {
    group: "Manage",
    items: [
      { label: "Design and setup", href: `/dashboard/events/${eventId}/design`, icon: Paintbrush },
      { label: "Edit event details", href: `/dashboard/events/${eventId}/settings`, icon: Settings },
      { label: "Sent emails", href: `/dashboard/events/${eventId}/emails`, icon: Mail },
      { label: "Imports", href: `/dashboard/events/${eventId}/imports`, icon: Upload },
    ],
  },
];

interface DashboardSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  onEventsClick?: () => void;
  onMobileNavigate?: () => void;
  className?: string;
}

export function DashboardSidebar({ collapsed, onToggle, onEventsClick, onMobileNavigate, className }: DashboardSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: access } = trpc.settings.getAccess.useQuery();
  // Fail closed while access is loading so restricted customers never see admin links flash.
  const isScoped = access?.readOnly === true || access?.scoped === true;
  const visibleNavigation = access === undefined
    ? []
    : isScoped
      ? [
          ...navigation.filter((item) => item.href === "/dashboard/events"),
          ...(access.canManageTeam ? [{ label: "Team", href: "/dashboard/team", icon: UserPlus }] : []),
        ]
      : navigation;
  // Unread messages from app users, shown as a badge on "Messages".
  const [unreadMessages, setUnreadMessages] = useState(0);
  useEffect(() => {
    if (access === undefined || isScoped) return;
    let cancelled = false;
    fetch("/api/dashboard/messages")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!cancelled && payload) setUnreadMessages(Number(payload.unreadCount ?? 0));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [access, isScoped, pathname]);
  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <aside
      className={cn(
        "glass-panel relative z-50 flex h-full min-h-0 flex-col border-r border-border text-foreground transition-all duration-300",
        className,
        collapsed ? "w-16" : "w-64"
      )}
    >
      {/* Logo */}
      <div className="flex h-20 items-center justify-between px-6">
        {collapsed ? (
          <Link href="/" aria-label="Return to iTicket website">
            <BrandMark className="h-11 w-11" />
          </Link>
        ) : (
          <Link href="/" aria-label="Return to iTicket website">
            <BrandWordmark
              className="gap-2.5"
              markClassName="h-11 w-11"
              textClassName="text-[1.55rem]"
            />
          </Link>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggle}
          aria-label={collapsed ? "Expand dashboard navigation" : "Collapse dashboard navigation"}
          className="h-8 w-8 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ChevronLeft
            className={cn(
              "h-5 w-5 transition-transform duration-500",
              collapsed && "rotate-180"
            )}
          />
        </Button>
      </div>

      <div className="px-4 mb-4">
        <div className="h-px bg-linear-to-r from-transparent via-border to-transparent" />
      </div>

      {/* Navigation */}
      <ScrollArea className="min-h-0 flex-1 overflow-y-auto px-3 py-2 overscroll-contain">
        <nav className="space-y-1.5">
          {access === undefined ? (
            <div className="space-y-3 px-1" aria-label="Loading navigation">
              {[1, 2, 3, 4, 5].map((item) => (
                <div key={item} className="h-11 rounded-2xl bg-muted/60 animate-pulse" />
              ))}
            </div>
          ) : visibleNavigation.map((item) => {
            const isActive = (item as { exact?: boolean }).exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={(event) => {
                  if (item.href === "/dashboard/events" && onEventsClick) {
                    event.preventDefault();
                    onEventsClick();
                    return;
                  }
                  onMobileNavigate?.();
                }}
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all duration-300 relative group outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "bg-primary text-white shadow-[0_0_22px_rgba(124,58,237,0.45)]"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
                aria-current={isActive ? "page" : undefined}
                title={collapsed ? item.label : undefined}
              >
                <item.icon className={cn(
                  "h-5 w-5 shrink-0 transition-transform duration-300 group-hover:scale-110",
                  isActive ? "text-white" : "text-muted-foreground group-hover:text-primary"
                )} />
                {!collapsed && <span>{item.label}</span>}
                {item.href === "/dashboard/messages" && unreadMessages > 0 ? (
                  <span
                    className={cn(
                      "rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-black text-white",
                      collapsed ? "absolute right-1 top-1" : "ml-auto"
                    )}
                    aria-label={`${unreadMessages} unread`}
                  >
                    {unreadMessages}
                  </span>
                ) : isActive && !collapsed ? (
                  <div className="absolute right-2 h-1.5 w-1.5 rounded-full bg-white/80" />
                ) : null}
              </Link>
            );
          })}
        </nav>

      </ScrollArea>

      <div className="px-4 my-2">
        <div className="h-px bg-linear-to-r from-transparent via-border to-transparent" />
      </div>

      {/* Bottom navigation */}
      {access && !access.readOnly && !access.scoped && (
      <div className="space-y-1.5 px-3 py-4">
        {bottomNavigation.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onMobileNavigate?.()}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all duration-300 group outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                isActive
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              aria-current={isActive ? "page" : undefined}
              title={collapsed ? item.label : undefined}
            >
              <item.icon className="h-5 w-5 shrink-0 transition-transform duration-300 group-hover:scale-110" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
        <button
          onClick={handleSignOut}
          className="group flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-muted-foreground transition-all duration-300 outline-none hover:bg-red-500/10 hover:text-red-400 focus-visible:ring-2 focus-visible:ring-red-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          title={collapsed ? "Sign Out" : undefined}
        >
          <LogOut className="h-5 w-5 shrink-0 transition-transform duration-300 group-hover:-translate-x-1" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
      )}
    </aside>
  );
}

export function MobileEventSidebar({
  eventId,
  onBack,
  onNavigate,
}: {
  eventId: string | null;
  onBack: () => void;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const { data: access } = trpc.settings.getAccess.useQuery();
  const navigation = eventId && access
    ? getEventNavigation(eventId)
        .map((group) => ({
          ...group,
          items: allowedEventRoutes(eventId, access)
            ? group.items.filter((item) => allowedEventRoutes(eventId, access)!.includes(item.href))
            : group.items,
        }))
        .filter((group) => group.items.length > 0)
    : [];

  return (
    <aside className="glass-panel relative z-50 flex h-full min-h-0 w-full flex-col border-r border-border text-foreground">
      <div className="flex h-20 items-center gap-3 border-b border-border px-5">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          className="h-10 w-10 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Back to dashboard menu"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <p className="text-sm font-black text-foreground">Events</p>
          <p className="text-xs text-muted-foreground">Event navigation</p>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 overflow-y-auto px-3 py-5 overscroll-contain">
        {!eventId ? (
          <div className="rounded-2xl border border-border bg-muted/30 p-4">
            <p className="font-bold text-foreground">Choose an event</p>
            <p className="mt-1 text-sm text-muted-foreground">Open an event first to manage its attendees, tickets, seating, and reports.</p>
            <Link
              href="/dashboard/events"
              onClick={onNavigate}
              className="mt-4 inline-flex rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white"
            >
              View events
            </Link>
          </div>
        ) : access === undefined ? (
          <div className="space-y-3 px-1" aria-label="Loading event navigation">
            {[1, 2, 3, 4, 5].map((item) => <div key={item} className="h-11 rounded-2xl bg-muted/60 animate-pulse" />)}
          </div>
        ) : (
          <div className="space-y-6">
            {navigation.map((group) => (
              <div key={group.group}>
                <div className="mb-2 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{group.group}</div>
                <nav className="space-y-1.5">
                  {group.items.map((item) => {
                    const isActive = item.href === `/dashboard/events/${eventId}`
                      ? pathname === item.href
                      : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onNavigate}
                        className={cn(
                          "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all duration-300",
                          isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                        aria-current={isActive ? "page" : undefined}
                      >
                        <item.icon className="h-5 w-5 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
    </aside>
  );
}
