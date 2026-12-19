"use client";

import Link from "next/link";
import { ChevronRight, HeartPulse } from "lucide-react";

import { cn } from "@/lib/cn";
import { useCycleAvailable } from "@/hooks/cycle/use-cycle";
import { DashCard } from "./ui";

/** A link to cycle tracking. Shown only when the server says it is available (female patients). */
export function CycleTile() {
  const { available, discreet } = useCycleAvailable();
  if (!available) return null;
  return (
    <DashCard id="cycle-tracking">
      <Link href="/dashboard/patient/cycle" className="flex items-center gap-3 rounded-control focus-visible:outline-none focus-visible:shadow-focus">
        <span className={cn("grid h-10 w-10 flex-shrink-0 place-items-center rounded-control bg-rose-50 text-rose-600", discreet && "bg-slate-100 text-slate-600")}>
          <HeartPulse className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-ink">{discreet ? "Wellness log" : "Cycle tracking"}</span>
          <span className="block text-xs text-ink-muted">{discreet ? "A private daily log. Only you can see it." : "Log your period and see estimates for the next one. Private to you."}</span>
        </span>
        <ChevronRight className="h-4 w-4 flex-shrink-0 text-slate-400" aria-hidden />
      </Link>
    </DashCard>
  );
}
