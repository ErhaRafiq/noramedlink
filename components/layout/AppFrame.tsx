"use client";

import { DOCTOR_NAV_GROUPS } from "@/lib/doctor-nav";
import { HelpChat } from "@/components/help/HelpChat";
import { Avatar } from "@/components/ui/avatar";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Bell, ClipboardCheck, CreditCard, FileText, HeartPulse, LayoutDashboard, LogOut, Siren, Stethoscope, UserRound, UserSearch, type LucideIcon } from "lucide-react";

import { LandingFooter } from "@/components/landing/LandingFooter";
import { NotificationLink } from "@/components/notifications/NotificationLink";
import { NAV_GROUPS, NAV_ITEMS } from "@/components/patient/workspace/layout";
import { FontPicker } from "@/components/ui/FontPicker";
import { NoraLogo } from "@/components/ui/NoraLogo";
import { TextSizeControl } from "@/components/ui/TextSizeControl";
import { useCycleAvailable } from "@/hooks/cycle/use-cycle";
import { signOut as endSession } from "@/lib/auth";
import { cn } from "@/lib/cn";
import type { AuthUser } from "@/lib/types";

type Item = { href: string; label: string; icon: LucideIcon };
type Group = { label: string | null; items: Item[] };

function groupsFor(user: AuthUser, cycle: { available: boolean; discreet: boolean }): Group[] {
  if (user.role === "patient") {
    const dashboard = (id: string): Item | null => {
      const item = NAV_ITEMS.find((entry) => entry.id === id);
      return item ? { href: id === "dashboard" ? "/dashboard/patient" : `/dashboard/patient#${id}`, label: item.label, icon: item.icon } : null;
    };
    const mine: Group[] = NAV_GROUPS.map((group) => ({
      label: group.label,
      items: group.ids.map(dashboard).filter((item): item is Item => item !== null),
    }));
    const services: Item[] = [
      { href: "/doctors", label: "Find a doctor", icon: Stethoscope },
      { href: "/symptoms", label: "Recommend a specialist", icon: UserSearch },
      { href: "/summarize", label: "Summarize a report", icon: FileText },
      { href: "/dashboard/patient/diagnoses", label: "My diagnoses", icon: Stethoscope },
      { href: "/dashboard/patient/tests", label: "My tests", icon: ClipboardCheck },
      { href: "/emergency", label: "Home visit", icon: Siren },
      { href: "/payments", label: "Payments", icon: CreditCard },
    ];
    if (cycle.available) services.push({ href: "/dashboard/patient/cycle", label: cycle.discreet ? "Wellness log" : "Cycle tracking", icon: HeartPulse });
    // Overview first, then the service pages (the reason a person is on these pages), then the rest of the dashboard.
    return [mine[0], { label: "Services", items: services }, ...mine.slice(1)];
  }
  if (user.role === "doctor") {
    return [
      ...DOCTOR_NAV_GROUPS.map((group) => ({ label: group.label, items: group.items.map(({ href, label, icon }) => ({ href, label, icon })) })),
      { label: null, items: [{ href: "/notifications", label: "Notifications", icon: Bell }] },
    ];
  }
  const home = "/admin";
  return [
    {
      label: null,
      items: [
        { href: home, label: "Dashboard", icon: LayoutDashboard },
        { href: "/notifications", label: "Notifications", icon: Bell },
        { href: "/profile", label: "My profile", icon: UserRound },
      ],
    },
  ];
}

function isActive(pathname: string, href: string) {
  const path = href.split("#")[0];
  if (href.includes("#")) return false;
  return pathname === path || (path !== "/" && pathname.startsWith(`${path}/`) && !["/dashboard/patient", "/admin", "/dashboard/doctor"].includes(path));
}

/**
 * The frame for signed-in people on every page outside their dashboard: the left sidebar (the same sections as the
 * dashboard, plus the service pages) and a slim strip with the bell, text size and font style. No top navigation bar.
 */
export function AppFrame({ user, children }: { user: AuthUser; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const cycle = useCycleAvailable();
  const groups = groupsFor(user, cycle);

  function signOut() {
    void endSession().then(() => router.push("/"));
  }

  return (
    <div data-calm={user.role !== "patient" || undefined} className="flex min-h-screen flex-col bg-surface-page print:min-h-0 print:bg-white">
      <aside className="site-chrome fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-white/85 backdrop-blur-md lg:flex">
        <div className="px-5 py-5">
          <NoraLogo />
        </div>
        <nav aria-label="Main sections" className="flex-1 space-y-5 overflow-y-auto px-3 pb-3">
          {groups.map((group) => (
            <div key={group.label ?? "top"}>
              {group.label ? <p className="mb-1.5 px-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">{group.label}</p> : null}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-[44px] items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium transition-colors",
                        active ? "bg-brand-blue-soft font-semibold text-brand-blue" : "text-slate-700 hover:bg-surface-soft hover:text-ink",
                      )}
                    >
                      <item.icon className={cn("h-[18px] w-[18px] flex-shrink-0", active ? "text-brand-blue" : "text-ink-muted")} strokeWidth={1.75} aria-hidden />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-line-divider p-4">
          <div className="flex items-center gap-3">
            <Avatar name={user.full_name} src={user.avatar_url} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.full_name}</p>
              <p className="text-xs capitalize text-ink-muted">{user.role} account</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Link href="/profile" className="flex min-h-[40px] flex-1 items-center gap-2 rounded-control px-2 text-sm font-medium text-slate-700 hover:bg-surface-soft">
              <UserRound className="h-4 w-4" aria-hidden /> Profile
            </Link>
            <button type="button" onClick={signOut} className="flex min-h-[40px] flex-1 items-center gap-2 rounded-control px-2 text-sm font-medium text-slate-700 hover:bg-surface-soft">
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      </aside>

      <header className="site-chrome sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur-md lg:pl-[248px]">
        <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <span className="lg:hidden">
            <NoraLogo />
          </span>
          <span className="hidden lg:block" />
          <div className="flex items-center gap-2">
            <TextSizeControl className="hidden sm:inline-flex" />
            <FontPicker />
            <NotificationLink />
            <button type="button" onClick={signOut} aria-label="Sign out" className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-ink-muted hover:text-ink lg:hidden">
              <LogOut className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
        <nav aria-label="Main sections" className="flex gap-2 overflow-x-auto px-4 pb-3 lg:hidden">
          {groups.flatMap((group) => group.items).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                isActive(pathname, item.href) ? "border-brand-blue bg-brand-blue-soft text-brand-blue" : "border-line bg-white text-slate-600 hover:text-ink",
              )}
            >
              <item.icon className="h-3.5 w-3.5" aria-hidden />
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="nm-main min-w-0 flex-1 lg:pl-[248px]">{children}</main>
      {user.role === "patient" ? <HelpChat /> : null}
      <div className="lg:pl-[248px]">
        <LandingFooter />
      </div>
    </div>
  );
}
