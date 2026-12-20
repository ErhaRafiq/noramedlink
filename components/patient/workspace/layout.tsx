"use client";

import { Avatar } from "@/components/ui/avatar";
import { useStoredSession } from "@/hooks/use-stored-session";
import Link from "next/link";

import { FontPicker } from "@/components/ui/FontPicker";
import { TextSizeControl } from "@/components/ui/TextSizeControl";
import {
  Activity,
  Bell,
  CalendarDays,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  Eye,
  FileText,
  HeartPulse,
  Home,
  KeyRound,
  LockKeyhole,
  LogOut,
  UserRound,
  Pill,
  Plus,
  Printer,
  Search,
  Settings,
  Siren,
  Sparkles,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";

import { NotificationLink } from "@/components/notifications/NotificationLink";
import { Button, ButtonLink } from "@/components/ui/button";
import { NoraLogo } from "@/components/ui/NoraLogo";
import { cn } from "@/lib/cn";

export const NAV_ITEMS: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: "dashboard", label: "Overview", icon: Home },
  { id: "care-team", label: "Doctor access", icon: KeyRound },
  { id: "vitals", label: "Vitals", icon: Activity },
  { id: "medications", label: "Today's medicines", icon: Pill },
  { id: "reports", label: "My reports", icon: FileText },
  { id: "insights", label: "Health flags", icon: HeartPulse },
  { id: "health-record", label: "My health record", icon: ClipboardList },
  { id: "access-history", label: "Who saw my record", icon: Eye },
  { id: "appointments", label: "Appointments", icon: CalendarDays },
  { id: "reminders", label: "Reminders", icon: Bell },
  { id: "settings", label: "Account", icon: Settings },
];

/** The cycle-tracking link: only for accounts the server says can use it, and worded neutrally in discreet mode. */
export type CycleLink = { available: boolean; discreet: boolean };
const CYCLE_HREF = "/dashboard/patient/cycle";
const CARE_LINKS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: "/dashboard/patient/appointments", label: "Appointments", icon: CalendarCheck },
  { href: "/dashboard/patient/diagnoses", label: "My diagnoses", icon: Stethoscope },
  { href: "/dashboard/patient/tests", label: "My tests", icon: ClipboardCheck },
];
const cycleLabel = (cycle: CycleLink) => (cycle.discreet ? "Wellness log" : "Cycle tracking");

/** The sidebar groups: the same sections as NAV_ITEMS, under small uppercase labels. */
export const NAV_GROUPS: Array<{ label: string | null; ids: string[] }> = [
  { label: null, ids: ["dashboard"] },
  { label: "Health", ids: ["vitals", "medications", "insights"] },
  { label: "Records", ids: ["reports", "health-record"] },
  { label: "Care", ids: ["appointments", "reminders", "care-team"] },
  { label: "Privacy", ids: ["access-history", "settings"] },
];

const QUICK_LINKS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: "/doctors", label: "Find a doctor", icon: Stethoscope },
  { href: "/summarize", label: "Summarize a report", icon: Sparkles },
  { href: "/emergency", label: "Home visit", icon: Siren },
  { href: "/dashboard/patient/print", label: "Print my record", icon: Printer },
];

export function WorkspaceSidebar({
  activeNav,
  onNavigate,
  userName,
  cycle,
}: {
  activeNav: string;
  onNavigate: (id: string) => void;
  userName: string | null;
  cycle: CycleLink;
}) {
  const { session } = useStoredSession();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-white xl:flex">
      <div className="px-5 py-5">
        <NoraLogo />
      </div>

      <nav aria-label="Dashboard sections" className="flex-1 space-y-5 overflow-y-auto px-3 pb-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.label ?? "top"}>
            {group.label ? <p className="mb-1.5 px-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">{group.label}</p> : null}
            <div className="space-y-0.5">
              {group.ids.map((id) => {
                const item = NAV_ITEMS.find((entry) => entry.id === id);
                if (!item) return null;
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm font-medium transition-colors",
                      isActive ? "bg-brand-blue-soft font-semibold text-brand-blue" : "text-slate-700 hover:bg-surface-soft hover:text-ink",
                    )}
                  >
                    <item.icon className={cn("h-[18px] w-[18px] flex-shrink-0", isActive ? "text-brand-blue" : "text-ink-muted")} strokeWidth={1.75} aria-hidden />
                    {item.label}
                  </button>
                );
              })}
              {group.label === "Health" ? (
                <>
                  {CARE_LINKS.map((l) => (
                    <Link key={l.href} href={l.href} className="flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-surface-soft hover:text-ink">
                      <l.icon className="h-[18px] w-[18px] flex-shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden />
                      {l.label}
                    </Link>
                  ))}
                </>
              ) : null}
              {group.label === "Health" && cycle.available ? (
                <Link
                  href={CYCLE_HREF}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-surface-soft hover:text-ink"
                >
                  <HeartPulse className="h-[18px] w-[18px] flex-shrink-0 text-ink-muted" strokeWidth={1.75} aria-hidden />
                  {cycleLabel(cycle)}
                </Link>
              ) : null}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line-divider p-4">
        <div className="flex items-center gap-3 rounded-control bg-surface-soft p-3">
          <Avatar name={userName ?? "Patient"} src={session?.user.avatar_url} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{userName ?? "Patient"}</p>
            <p className="text-xs text-ink-muted">Patient account</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function WorkspaceHeader({
  searchQuery,
  onSearchChange,
  attentionCount,
  onNavigate,
  cycle,
}: {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  /** Medicines due plus critical flags: what the patient should look at now. */
  attentionCount: number;
  onNavigate: (id: string) => void;
  cycle: CycleLink;
}) {
  return (
    <header id="dashboard" className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
      <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between xl:px-8">
        <div className="flex items-center gap-3 lg:flex-1">
          <span className="xl:hidden">
            <NoraLogo />
          </span>
          <label className="relative min-w-0 flex-1 lg:max-w-[420px]">
            <span className="sr-only">Search reports</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search reports by title, file or summary"
              className="form-field pl-9"
            />
          </label>
        </div>
        <div className="flex items-center justify-end gap-2">
          <TextSizeControl />
          <FontPicker />
          <NotificationLink />
          <Button
            variant="secondary"
            size="sm"
            className="relative h-11 w-11 flex-shrink-0 px-0"
            onClick={() => onNavigate("medications")}
            aria-label={attentionCount > 0 ? `${attentionCount} items need attention: show today's medicines` : "Nothing needs attention right now"}
            icon={<Pill className="h-4 w-4" />}
          >
            {attentionCount > 0 ? (
              <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-xs font-semibold text-white">
                {attentionCount}
              </span>
            ) : null}
          </Button>
          <Button className="flex-shrink-0" icon={<Plus className="h-4 w-4" />} onClick={() => onNavigate("appointments")}>
            <span className="hidden sm:inline">Book appointment</span>
            <span className="sm:hidden">Book</span>
          </Button>
        </div>
      </div>

      <nav aria-label="Dashboard sections" className="flex gap-2 overflow-x-auto px-4 pb-3 xl:hidden">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-line-strong hover:text-ink"
          >
            <item.icon className="h-3.5 w-3.5" aria-hidden />
            {item.label}
          </button>
        ))}
        {CARE_LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-line-strong hover:text-ink">
            <l.icon className="h-3.5 w-3.5" aria-hidden />
            {l.label}
          </Link>
        ))}
        {cycle.available ? (
          <Link
            href={CYCLE_HREF}
            className="inline-flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-line-strong hover:text-ink"
          >
            <HeartPulse className="h-3.5 w-3.5" aria-hidden />
            {cycleLabel(cycle)}
          </Link>
        ) : null}
      </nav>
    </header>
  );
}

/** The page title: 28px, one line of description underneath. */
export function PageIntro({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h1 className="text-[28px] font-bold leading-tight text-ink">{title}</h1>
      <p className="mt-1 text-[15px] text-ink-muted">{description}</p>
    </div>
  );
}

/** One line under each page title. */
export const VIEW_DESCRIPTIONS: Record<string, string> = {
  dashboard: "Your reports, vitals and medicines in one place",
  "care-team": "Give a doctor one-time access to your file",
  vitals: "Add a reading and see how it changes over time",
  medications: "What to take today, and your prescriptions",
  reports: "Upload reports and read their plain-language summaries",
  insights: "Results above or below the usual range, found by fixed rules",
  "health-record": "Allergies, conditions, medicines and surgeries",
  "access-history": "Everyone who opened or changed your record",
  appointments: "Your upcoming and past visits",
  reminders: "Medicine reminders and their times",
  settings: "Your account and privacy",
};

export function QuickLinks() {
  return (
    <nav aria-label="Quick links" className="flex flex-wrap gap-2">
      {QUICK_LINKS.map((link) => (
        <ButtonLink key={link.href} href={link.href} variant="secondary" size="sm" icon={<link.icon className="h-3.5 w-3.5" />}>
          {link.label}
        </ButtonLink>
      ))}
    </nav>
  );
}

/** Account footer: who can see the records (true by design) and sign out. */
export function SettingsStrip({ onSignOut }: { onSignOut: () => void }) {
  return (
    <section id="settings" className="scroll-mt-24 rounded-card border border-line bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-control bg-blue-50 text-brand-blue">
            <LockKeyhole className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-[17px] font-semibold text-ink">Who can see your records</h2>
            <p className="mt-0.5 max-w-2xl text-sm leading-6 text-ink-muted">
              Only you, and a doctor while you have given them a one-time code. Doctor access ends when the consultation is ended
              or the code&apos;s access expires.
            </p>
          </div>
        </div>
        <div className="flex flex-shrink-0 flex-wrap gap-2">
          <ButtonLink href="/profile" variant="secondary" icon={<UserRound className="h-4 w-4" />}>
            My profile
          </ButtonLink>
          <Button variant="secondary" onClick={onSignOut} icon={<LogOut className="h-4 w-4" />}>
            Sign out
          </Button>
        </div>
      </div>
    </section>
  );
}
