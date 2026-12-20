"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { ChevronsLeft, ChevronsRight, LogOut, MoreHorizontal, Search, UserRound, X } from "lucide-react";

import { NotificationLink } from "@/components/notifications/NotificationLink";
import { Avatar } from "@/components/ui/avatar";
import { FontPicker } from "@/components/ui/FontPicker";
import { NoraLogo } from "@/components/ui/NoraLogo";
import { TextSizeControl } from "@/components/ui/TextSizeControl";
import { useStoredSession } from "@/hooks/use-stored-session";
import { cn } from "@/lib/cn";
import { DOCTOR_NAV_GROUPS, isDoctorNavActive, type DoctorNavItem } from "@/lib/doctor-nav";

export type PatientSearchItem = { id: number; name: string };

const COLLAPSE_KEY = "nora_doctor_nav_collapsed";

/**
 * Frame for the doctor's pages. Large screens: a sidebar (248 px, collapsible to icons) with grouped links, and a slim top bar
 * with patient search, notifications, text size and font. Phones: a bottom bar with the main sections and a "More" sheet.
 */
export function DoctorShell({
  userName,
  userMeta,
  patients,
  onSignOut,
  children,
}: {
  userName: string;
  userMeta?: string;
  patients: PatientSearchItem[];
  onSignOut: () => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { session } = useStoredSession();
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    // Read after mount, so the server and the first browser render agree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMoreOpen(false); // a page change closes the sheet
  }, [pathname]);

  function toggle() {
    setCollapsed((value) => {
      window.localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      return !value;
    });
  }

  const bottom = DOCTOR_NAV_GROUPS.flatMap((g) => g.items).filter((item) => item.bottom);

  return (
    <div data-calm className="min-h-screen bg-surface-page print:min-h-0 print:bg-white">
      <aside
        className={cn("site-chrome nm-sidebar fixed inset-y-3 left-3 z-30 hidden flex-col transition-[width] duration-200 lg:flex", collapsed ? "w-[72px]" : "w-[248px]")}
      >
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between gap-2")}>
          {collapsed ? <NoraLogo compact inverse /> : <NoraLogo inverse />}
        </div>
        <nav aria-label="Doctor sections" className="mt-6 flex-1 space-y-5 overflow-y-auto">
          {DOCTOR_NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {collapsed ? <hr className="mx-3 mb-2 border-white/10" /> : <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{group.label}</p>}
              <div className="space-y-1">
                {group.items.map((item) => (
                  <SideLink key={item.href} item={item} active={isDoctorNavActive(pathname, item)} collapsed={collapsed} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={toggle}
            aria-label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
            aria-expanded={!collapsed}
            className={cn("nm-sidebar-item w-full text-slate-300", collapsed ? "justify-center" : "text-left")}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" aria-hidden /> : <ChevronsLeft className="h-4 w-4" aria-hidden />}
            {collapsed ? null : "Collapse"}
          </button>
          <div className={cn("mt-2 flex items-center gap-3", collapsed && "justify-center")}>
            <Avatar name={userName} src={session?.user.avatar_url} />
            {collapsed ? null : (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{userName}</p>
                {userMeta ? <p className="truncate text-xs text-slate-300">{userMeta}</p> : null}
              </div>
            )}
          </div>
          <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out" className={cn("nm-sidebar-item mt-2 w-full text-slate-300", collapsed ? "justify-center" : "text-left")}>
            <LogOut className="h-4 w-4" aria-hidden />
            {collapsed ? null : "Sign out"}
          </button>
        </div>
      </aside>

      <div className={cn("min-w-0 pb-24 transition-[padding] duration-200 lg:pb-0", collapsed ? "lg:pl-[96px]" : "lg:pl-[272px]")}>
        <header className="site-chrome sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-2 px-3 py-2.5 sm:px-6">
            <div className="lg:hidden">
              <NoraLogo compact />
            </div>
            <PatientSearch patients={patients} />
            <div className="ml-auto flex items-center gap-1">
              <TextSizeControl className="hidden sm:flex" />
              <FontPicker className="hidden sm:block" align="right" />
              <NotificationLink />
              <Link href="/profile" aria-label="My profile" className="rounded-full p-1.5 hover:bg-white/60">
                <UserRound className="h-5 w-5 text-ink-muted" aria-hidden />
              </Link>
            </div>
          </div>
        </header>
        <main className="nm-main min-w-0">
          <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">{children}</div>
        </main>
      </div>

      <nav aria-label="Main sections" className="site-chrome fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur-xl lg:hidden">
        <ul className="mx-auto flex max-w-xl items-stretch justify-around">
          {bottom.map((item) => {
            const active = isDoctorNavActive(pathname, item);
            return (
              <li key={item.href} className="min-w-0 flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium", active ? "text-brand-blue" : "text-ink-muted")}
                >
                  <item.icon className="h-5 w-5" aria-hidden />
                  <span className="max-w-full truncate">{item.label.replace("Reports to review", "Reports").replace("My patients", "Patients")}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              aria-controls="doctor-more"
              className={cn("flex min-h-[56px] w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium", moreOpen ? "text-brand-blue" : "text-ink-muted")}
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden />
              More
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen ? (
        <div id="doctor-more" role="dialog" aria-label="More" className="site-chrome fixed inset-x-3 bottom-[68px] z-40 rounded-card border border-line bg-white p-3 shadow-card-hover lg:hidden">
          <div className="mb-1 flex items-center justify-between px-2">
            <p className="text-sm font-semibold text-ink">More</p>
            <button type="button" onClick={() => setMoreOpen(false)} aria-label="Close" className="rounded-full p-1.5 hover:bg-slate-100">
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          {DOCTOR_NAV_GROUPS.flatMap((g) => g.items)
            .filter((item) => !item.bottom)
            .map((item) => (
              <Link key={item.href} href={item.href} className="flex min-h-[44px] items-center gap-3 rounded-control px-3 text-sm font-medium text-ink hover:bg-slate-50">
                <item.icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            ))}
          <div className="flex items-center gap-2 px-2 py-2 sm:hidden">
            <TextSizeControl />
            <FontPicker align="left" />
          </div>
          <button type="button" onClick={onSignOut} className="flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 text-left text-sm font-medium text-ink hover:bg-slate-50">
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SideLink({ item, active, collapsed }: { item: DoctorNavItem; active: boolean; collapsed: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={cn("nm-sidebar-item w-full", collapsed ? "justify-center" : "text-left", active && "nm-sidebar-item-active")}
    >
      <item.icon className="h-4 w-4 flex-shrink-0" aria-hidden />
      {collapsed ? null : item.label}
    </Link>
  );
}

/** Finds one of the doctor's patients with access by name and opens the file. Patients without access are not listed. */
function PatientSearch({ patients }: { patients: PatientSearchItem[] }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? patients.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 6) : [];
  }, [patients, query]);

  function go(id: number) {
    setQuery("");
    setOpen(false);
    router.push(`/dashboard/doctor/patients/${id}`);
  }

  return (
    <div className="relative min-w-0 flex-1 basis-48 sm:max-w-sm">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
      <input
        type="search"
        role="combobox"
        aria-expanded={open && query.trim() !== ""}
        aria-controls={listId}
        aria-label="Search my patients"
        placeholder="Search my patients"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && results[0]) go(results[0].id);
          if (e.key === "Escape") setOpen(false);
        }}
        className="form-field min-h-[40px] w-full py-1.5 pl-9 text-sm"
      />
      {open && query.trim() ? (
        <ul id={listId} role="listbox" aria-label="Matching patients" className="absolute z-30 mt-1 w-full overflow-hidden rounded-control border border-line bg-white shadow-card-hover">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-muted">No patient with access matches.</li>
          ) : (
            results.map((p) => (
              <li key={p.id} role="option" aria-selected="false">
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => go(p.id)} className="block min-h-[44px] w-full truncate px-3 text-left text-sm text-ink hover:bg-slate-50">
                  {p.name}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
