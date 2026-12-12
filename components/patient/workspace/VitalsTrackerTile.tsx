"use client";

import Link from "next/link";
import { ChevronRight, HeartPulse } from "lucide-react";

import { DashCard } from "./ui";

/** A link to the health tracker (blood pressure, sugar, weight and BMI), above the simple vitals log. */
export function VitalsTrackerTile() {
  return (
    <DashCard id="health-tracker">
      <Link href="/dashboard/patient/vitals" className="flex items-center gap-3 rounded-control focus-visible:outline-none focus-visible:shadow-focus">
        <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-control bg-blue-50 text-blue-600">
          <HeartPulse className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-ink">Health tracker</span>
          <span className="block text-xs text-ink-muted">Blood pressure, sugar, weight and BMI: today&apos;s reading, trends and gentle warnings.</span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden />
      </Link>
    </DashCard>
  );
}
