"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MAX_RANGES, TIME_OPTIONS, label, secondShift, slotCount, type DayState, type Range } from "@/lib/hours";

function TimeSelect({ id, name, value, onChange }: { id: string; name: string; value: string; onChange: (value: string) => void }) {
  // An older value that is not on the quarter-hour grid is still shown, so nothing is silently changed.
  const options = TIME_OPTIONS.includes(value) ? TIME_OPTIONS : [...TIME_OPTIONS, value].sort();
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {name}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="form-field min-h-[44px] w-[8.5rem] py-2">
        {options.map((t) => (
          <option key={t} value={t}>
            {label(t)}
          </option>
        ))}
      </select>
    </>
  );
}

/** One day: a switch, one From-To range, an optional second range, and what patients will be able to book. */
export function DayRow({
  name,
  index,
  day,
  length,
  gap,
  onChange,
}: {
  name: string;
  index: number;
  day: DayState;
  length: number;
  gap: number;
  onChange: (next: DayState) => void;
}) {
  const [open, setOpen] = useState(false); // phones: a day is collapsed to one line until opened
  const slots = day.on ? slotCount(day.ranges, length, gap) : 0;
  const summary = day.on ? day.ranges.map((r) => `${label(r.start)} – ${label(r.end)}`).join(", ") : "Off";

  function setRange(i: number, patch: Partial<Range>) {
    onChange({ ...day, ranges: day.ranges.map((r, n) => (n === i ? { ...r, ...patch } : r)) });
  }
  function toggle(on: boolean) {
    onChange({ on, ranges: on && day.ranges.length === 0 ? [{ start: "09:00", end: "17:00" }] : day.ranges });
    if (on) setOpen(true);
  }

  return (
    <div role="group" aria-label={name} className="rounded-control border border-line p-3">
      <div className="flex items-center gap-3">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2">
          <input type="checkbox" role="switch" checked={day.on} onChange={(e) => toggle(e.target.checked)} aria-label={`${name} available`} className="h-5 w-5 accent-[#C42F7A]" />
          <span className="w-24 text-sm font-semibold text-ink">{name}</span>
        </label>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={`day-${index}`}
          className="ml-auto flex min-h-[44px] min-w-0 flex-1 items-center justify-end gap-2 text-sm text-ink-muted md:hidden"
        >
          <span className="truncate">{summary}</span>
          <ChevronDown className={cn("h-4 w-4 flex-shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
        {!day.on ? <span className="hidden text-sm text-ink-muted md:inline">Off</span> : null}
        <div className={cn("hidden min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 md:flex", !day.on && "md:hidden")}>
          {day.on ? <Ranges day={day} index={index} name={name} setRange={setRange} onChange={onChange} /> : null}
        </div>
        {day.on ? (
          <p className="hidden flex-shrink-0 text-xs text-ink-muted md:block" aria-live="polite">
            {slots > 0 ? `${slots} slot${slots === 1 ? "" : "s"} of ${length} min` : "No appointment fits"}
          </p>
        ) : null}
      </div>
      {day.on ? (
        <div id={`day-${index}`} className={cn("mt-2 space-y-2 md:hidden", !open && "hidden")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Ranges day={day} index={index} name={name} setRange={setRange} onChange={onChange} idPrefix="m" />
          </div>
          <p className="text-xs text-ink-muted">{slots > 0 ? `Patients can book ${slots} slot${slots === 1 ? "" : "s"} of ${length} min` : "No appointment fits in this range."}</p>
        </div>
      ) : null}
    </div>
  );
}

function Ranges({
  day,
  index,
  name,
  setRange,
  onChange,
  idPrefix = "d",
}: {
  day: DayState;
  index: number;
  name: string;
  setRange: (i: number, patch: Partial<Range>) => void;
  onChange: (next: DayState) => void;
  idPrefix?: string;
}) {
  return (
    <>
      {day.ranges.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          {i > 0 ? <span className="text-xs font-medium text-ink-muted">Second shift</span> : null}
          <TimeSelect id={`${idPrefix}-from-${index}-${i}`} name={`${name} from${i > 0 ? " (second shift)" : ""}`} value={r.start} onChange={(v) => setRange(i, { start: v })} />
          <span className="text-ink-muted" aria-hidden>
            –
          </span>
          <TimeSelect id={`${idPrefix}-to-${index}-${i}`} name={`${name} to${i > 0 ? " (second shift)" : ""}`} value={r.end} onChange={(v) => setRange(i, { end: v })} />
          {i > 0 ? (
            <Button variant="ghost" size="sm" aria-label={`Remove ${name} second shift`} icon={<Trash2 className="h-4 w-4" />} onClick={() => onChange({ ...day, ranges: day.ranges.filter((_, n) => n !== i) })} />
          ) : null}
        </div>
      ))}
      {day.ranges.length < MAX_RANGES ? (
        <button
          type="button"
          onClick={() => onChange({ ...day, ranges: [...day.ranges, secondShift(day.ranges)] })}
          className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-brand-blue hover:underline"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add break / second shift
        </button>
      ) : null}
    </>
  );
}
