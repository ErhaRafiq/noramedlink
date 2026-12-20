"use client";

import { Flame, Lock, Trophy } from "lucide-react";

import { CountUp } from "@/components/fun/CountUp";
import { ProgressRing } from "@/components/fun/ProgressRing";
import { cn } from "@/lib/cn";
import type { MedicineStreak } from "@/lib/types";

const BADGES = [7, 30, 100] as const;

/** Today's ring ("3 of 4 taken"), the streak with its flame, and the 7, 30 and 100-day badges. */
export function StreakPanel({ taken, total, streak }: { taken: number; total: number; streak: MedicineStreak | null }) {
  const days = streak?.current_streak ?? 0;
  const best = streak?.best_streak ?? 0;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <ProgressRing value={taken} max={total} label={`${taken} of ${total} doses taken today`}>
        <div>
          <p className="text-2xl font-bold leading-none text-ink">
            <CountUp value={taken} />
            <span className="text-sm font-semibold text-ink-muted"> / {total}</span>
          </p>
          <p className="mt-1 text-[11px] font-medium text-ink-muted">taken</p>
        </div>
      </ProgressRing>
      <div className="min-w-0 space-y-2">
        <p className="text-sm font-semibold text-ink">{total === 0 ? "No doses today" : `${taken} of ${total} taken today`}</p>
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Flame className={cn("h-5 w-5", days > 0 ? "text-orange-500" : "text-ink-muted")} aria-hidden />
          {days > 0 ? `${days}-day streak` : "Start a streak: take every dose today"}
        </p>
        <ul className="flex flex-wrap gap-1.5" aria-label="Streak badges">
          {BADGES.map((n) => {
            const earned = best >= n;
            return (
              <li
                key={n}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold",
                  earned ? "border-amber-200 bg-amber-50 text-amber-800" : "border-line bg-surface-soft text-ink-muted",
                )}
              >
                {earned ? <Trophy className="h-3.5 w-3.5" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}
                {n} days
                <span className="sr-only">{earned ? " badge earned" : " badge not earned yet"}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
