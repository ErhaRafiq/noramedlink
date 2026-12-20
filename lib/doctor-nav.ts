import { CalendarDays, FileSearch, Home, LayoutDashboard, Settings, Users, CalendarClock, Flame, type LucideIcon } from "lucide-react";

export type DoctorNavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean; bottom?: boolean };
export type DoctorNavGroup = { label: string; items: DoctorNavItem[] };

const BASE = "/dashboard/doctor";

/** The doctor's sections, one page each. Only pages that exist are listed. */
export const DOCTOR_NAV_GROUPS: DoctorNavGroup[] = [
  {
    label: "Work",
    items: [
      { href: BASE, label: "Home", icon: LayoutDashboard, exact: true, bottom: true },
      { href: `${BASE}/appointments`, label: "Appointments", icon: CalendarDays, bottom: true },
      { href: `${BASE}/clinic`, label: "Today's clinic", icon: Flame },
      { href: `${BASE}/patients`, label: "My patients", icon: Users, bottom: true },
      { href: `${BASE}/reports`, label: "Reports to review", icon: FileSearch, bottom: true },
      { href: `${BASE}/home-visits`, label: "Home visits", icon: Home },
    ],
  },
  {
    label: "Me",
    items: [
      { href: "/profile#hours", label: "Schedule", icon: CalendarClock },
      { href: "/profile", label: "Settings", icon: Settings },
    ],
  },
];

export function isDoctorNavActive(pathname: string, item: DoctorNavItem) {
  if (item.href.includes("#")) return false;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
