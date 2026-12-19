"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { addDays, isoDate } from "@/lib/cycle";
import type { CycleCalendarDay } from "@/lib/types";

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** This week, Monday to Sunday, from the same calendar the Calendar tab uses. Tap a day to log it. */
export function WeekStrip({ version, onPick }: { version: number; onPick: (day: string) => void }) {
  const today = isoDate(new Date());
  const [days, setDays] = useState<Record<string, CycleCalendarDay>>({});
  const monday = addDays(today, -((new Date().getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  useEffect(() => {
    let current = true;
    const months = Array.from(new Set([week[0].slice(0, 7), week[6].slice(0, 7)]));
    Promise.all(months.map((m) => api.cycleCalendar(m)))
      .then((results) => {
        if (!current) return;
        const next: Record<string, CycleCalendarDay> = {};
        for (const result of results) for (const day of result.days) next[day.day] = day;
        setDays(next);
      })
      .catch(() => {
        if (current) setDays({});
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, monday]);

  return (
    <div className="cy-card">
      <h2 className="text-base font-extrabold">This week</h2>
      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {week.map((day, index) => {
          const info = days[day];
          const future = day > today;
          return (
            <button
              key={day}
              type="button"
              disabled={future}
              onClick={() => onPick(day)}
              aria-label={`Log ${day}${info?.period ? ", period" : info?.fertile ? ", fertile window" : ""}`}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-2xl px-0.5 py-2 text-xs font-bold transition-transform active:scale-95 disabled:opacity-50",
                day === today && "ring-2 ring-[var(--cy-rose)]",
              )}
              style={{ background: info?.period ? "var(--cy-rose)" : info?.fertile ? "var(--cy-mint)" : info?.predicted_period ? "var(--cy-peach)" : "var(--cy-blush)", color: info?.period ? "#fff" : "var(--cy-text)" }}
            >
              <span className="opacity-80">{NAMES[index]}</span>
              <span className="text-sm">{Number(day.slice(8))}</span>
              <span className={cn("h-1.5 w-1.5 rounded-full bg-current", !info?.logged && "opacity-0")} aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}
