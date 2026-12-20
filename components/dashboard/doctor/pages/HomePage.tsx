"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarDays, FileSearch, UserRound, Users, type LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useNotificationCenter } from "@/components/notifications/NotificationsProvider";
import { CLINIC_TIME_ZONE, clinicDateTime } from "@/lib/datetime";
import { useDoctor } from "../DoctorContext";
import { PageTitle } from "./PageTitle";

const BASE = "/dashboard/doctor";

// Links saved in older notifications and emails point at a section of the old single page.
const LEGACY_HASH: Record<string, string> = {
  "#appointments": `${BASE}/appointments`,
  "#home-visits": `${BASE}/home-visits`,
  "#emergency": `${BASE}/home-visits`,
  "#unlock": `${BASE}/patients`,
  "#patient-file": `${BASE}/patients`,
  "#clinical-summary": `${BASE}/patients`,
  "#health-record": `${BASE}/patients`,
  "#consultation": `${BASE}/patients`,
  "#prescribe": `${BASE}/patients`,
  "#workload": `${BASE}/appointments`,
};

function Tile({ href, label, value, detail, icon: Icon }: { href: string; label: string; value: string | number; detail: string; icon: LucideIcon }) {
  return (
    <Link href={href} className="group block rounded-card border border-line bg-white p-5 shadow-card transition hover:shadow-card-hover focus-visible:shadow-focus">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-ink-muted">{label}</p>
        <Icon className="h-5 w-5 flex-shrink-0 text-brand-blue" aria-hidden />
      </div>
      <p className="mt-3 break-words text-2xl font-semibold text-ink">{value}</p>
      <p className="mt-1 break-words text-xs text-ink-muted">{detail}</p>
    </Link>
  );
}

/** The doctor's home: a few summary tiles, each opening its own page. */
export function HomePage() {
  const router = useRouter();
  const { user, dashboard } = useDoctor();
  const { overview, profile, isLoading } = dashboard;
  const { unread } = useNotificationCenter();
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const target = LEGACY_HASH[window.location.hash];
    if (target) router.replace(target);
  }, [router]);

  const name = (profile?.full_name ?? overview?.doctor.name ?? user.full_name ?? "").replace(/^dr\.?\s*/i, "");
  const profileLine = [profile?.specialization, profile?.hospital_name].filter(Boolean).join(" · ");

  const day = (value: string | number | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: CLINIC_TIME_ZONE }).format(new Date(value));
  const booked = (overview?.appointments ?? []).filter((a) => a.status === "BOOKED");
  const today = booked.filter((a) => day(a.date) === day(now));
  const next = booked.filter((a) => new Date(a.date).getTime() >= now).sort((a, b) => +new Date(a.date) - +new Date(b.date))[0];
  const flagged = (overview?.medicalRecords ?? []).filter((r) => r.validationStatus === "HIGH_RISK" || r.validationStatus === "CAUTION").length;

  return (
    <>
      <PageTitle eyebrow="Doctor dashboard" title={name ? `Dr. ${name}` : "Overview"} text={profileLine || "Your day at a glance."} />
      {isLoading || !overview ? (
        <div role="status" aria-label="Loading the doctor dashboard" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : (
        <section aria-label="Summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Tile href={`${BASE}/appointments`} label="Today's appointments" value={today.length} detail={today.length === 1 ? "booked for today" : "booked for today (clinic time)"} icon={CalendarDays} />
          <Tile
            href={next ? `${BASE}/patients/${next.userId}` : `${BASE}/appointments`}
            label="Next patient"
            value={next ? next.patientName : "None booked"}
            detail={next ? `${clinicDateTime(next.date)} PKT` : "No upcoming booked appointment"}
            icon={UserRound}
          />
          <Tile href={`${BASE}/reports`} label="Reports to review" value={flagged} detail={`needing attention, of ${overview.stats.medicalRecords} shared`} icon={FileSearch} />
          <Tile href={`${BASE}/patients`} label="Patients with access" value={overview.stats.patients} detail="unlocked by one-time code" icon={Users} />
          <Tile href="/notifications" label="Notifications" value={unread} detail={unread === 1 ? "unread" : "unread"} icon={Bell} />
        </section>
      )}
      {overview && overview.stats.appointments === 0 && overview.stats.patients === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">Nothing here yet. Patients appear after they book you or share a one-time code.</p>
        </Card>
      ) : null}
    </>
  );
}
