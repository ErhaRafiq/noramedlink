"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { isoDate, monthKey, monthTitle, shiftMonth } from "@/lib/cycle";
import type { CycleCalendar as Calendar, CycleCalendarDay } from "@/lib/types";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dayClass(day: CycleCalendarDay) {
  if (day.period) return "bg-[var(--cy-rose)] text-white";
  if (day.ovulation) return "bg-[var(--cy-lavender)] text-[#2a1a4a]";
  if (day.fertile) return "bg-[var(--cy-mint)] text-[#12382c]";
  if (day.predicted_period) return "border-2 border-dashed border-[var(--cy-rose)] bg-[var(--cy-peach)] text-[#5a2a1a]";
  return "bg-[var(--cy-blush)] text-ink";
}

function dayLabel(day: CycleCalendarDay) {
  const parts = [day.day];
  if (day.period) parts.push("period");
  if (day.predicted_period) parts.push("predicted period");
  if (day.ovulation) parts.push("estimated ovulation");
  else if (day.fertile) parts.push("fertile window");
  if (day.logged) parts.push("logged");
  return parts.join(", ");
}

/** A month grid. Pick a day to log it. Reloads whenever `version` changes (after any edit). */
export function CycleCalendar({ version, selected, onSelect }: { version: number; selected: string; onSelect: (day: string) => void }) {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [data, setData] = useState<Calendar | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const today = isoDate(new Date());

  useEffect(() => {
    let current = true;
    api
      .cycleCalendar(month)
      .then((result) => {
        if (!current) return;
        setData(result);
        setError("");
      })
      .catch((err: unknown) => {
        if (current) setError(err instanceof Error ? err.message : "The calendar could not be loaded.");
      });
    return () => {
      current = false;
    };
  }, [month, version, attempt]);

  const lead = data ? (new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1).getDay() + 6) % 7 : 0;

  return (
    <div className="cy-card">
      <CardHeader
        eyebrow="Calendar"
        title={monthTitle(month)}
        action={
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} icon={<ChevronLeft className="h-4 w-4" />} />
            <Button variant="ghost" size="sm" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} icon={<ChevronRight className="h-4 w-4" />} />
          </div>
        }
      />
      {error ? (
        <ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-ink-muted" aria-hidden>
            {WEEKDAYS.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: lead }).map((_, index) => (
              <span key={`lead-${index}`} />
            ))}
            {data.days.map((day) => (
              <button
                key={day.day}
                type="button"
                disabled={day.day > today}
                aria-label={dayLabel(day)}
                aria-pressed={selected === day.day}
                onClick={() => onSelect(day.day)}
                className={cn(
                  "relative grid aspect-square min-w-0 place-items-center rounded-2xl text-sm font-bold transition-colors disabled:opacity-40",
                  dayClass(day),
                  selected === day.day && "ring-2 ring-[var(--cy-text)] ring-offset-1",
                  day.day === today && !day.period && "font-bold underline underline-offset-2",
                )}
              >
                {Number(day.day.slice(8))}
                {day.logged ? <span className="absolute bottom-1 h-1 w-1 rounded-full bg-current" aria-hidden /> : null}
              </button>
            ))}
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-muted" aria-label="Calendar key">
            <Key swatch="bg-[var(--cy-rose)]">Logged period</Key>
            <Key swatch="border-2 border-dashed border-[var(--cy-rose)] bg-[var(--cy-peach)]">Predicted period</Key>
            <Key swatch="bg-[var(--cy-mint)]">Fertile window</Key>
            <Key swatch="bg-[var(--cy-lavender)]">Estimated ovulation</Key>
            <li className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-ink-muted" aria-hidden /> Day logged
            </li>
          </ul>
          {data.paused ? <p className="mt-3 text-xs text-ink-muted">Predictions are paused while your profile says you are pregnant.</p> : null}
        </>
      )}
    </div>
  );
}

function Key({ swatch, children }: { swatch: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={cn("h-3 w-3 rounded-sm", swatch)} aria-hidden /> {children}
    </li>
  );
}
