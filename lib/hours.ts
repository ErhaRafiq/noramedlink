/** Weekly-hours helpers: pure functions, no React. The server checks the same rules again. */

import type { AvailabilityWindow } from "./types";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export type Range = { start: string; end: string }; // "HH:MM"
export type DayState = { on: boolean; ranges: Range[] };
export const MAX_RANGES = 2; // a main shift and, optionally, a second one after a break

export const hhmm = (value: string) => value.slice(0, 5);
export const minutesOf = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
export const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Every quarter of an hour in a day. */
export const TIME_OPTIONS: string[] = Array.from({ length: 96 }, (_, i) => timeOf(i * 15));

/** "09:00" -> "9:00 AM". */
export function label(value: string): string {
  const m = minutesOf(value);
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Back-to-back (or overlapping) ranges become one: 9-10, 10-11, 11-12, 12-1 -> 9-1. */
export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && minutesOf(r.start) <= minutesOf(last.end)) {
      if (minutesOf(r.end) > minutesOf(last.end)) last.end = r.end;
    } else out.push({ ...r });
  }
  return out;
}

export function daysFromWindows(windows: AvailabilityWindow[]): DayState[] {
  return DAYS.map((_, weekday) => {
    const ranges = mergeRanges(windows.filter((w) => w.weekday === weekday).map((w) => ({ start: hhmm(w.start_time), end: hhmm(w.end_time) })));
    return { on: ranges.length > 0, ranges };
  });
}

export function windowsFromDays(days: DayState[], slotMinutes: number): AvailabilityWindow[] {
  return days.flatMap((day, weekday) => (day.on ? day.ranges.map((r) => ({ weekday, start_time: r.start, end_time: r.end, slot_minutes: slotMinutes })) : []));
}

/** How many appointments fit in the ranges of one day: each takes `length`, with `gap` idle minutes between them. */
export function slotCount(ranges: Range[], length: number, gap: number): number {
  return ranges.reduce((total, r) => {
    const span = minutesOf(r.end) - minutesOf(r.start);
    return span < length ? total : total + Math.floor((span + gap) / (length + gap));
  }, 0);
}

/** A friendly reason a day cannot be saved, or null. */
export function dayProblem(name: string, day: DayState, length: number): string | null {
  if (!day.on) return null;
  for (const [i, r] of day.ranges.entries()) {
    const where = day.ranges.length > 1 ? ` (${i === 0 ? "first" : "second"} time range)` : "";
    if (minutesOf(r.end) <= minutesOf(r.start)) return `${name}${where}: the "To" time must be later than the "From" time.`;
    if (minutesOf(r.end) - minutesOf(r.start) < length) return `${name}${where}: this range is shorter than one ${length}-minute appointment.`;
  }
  const ordered = [...day.ranges].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  for (let i = 1; i < ordered.length; i++) {
    if (minutesOf(ordered[i].start) < minutesOf(ordered[i - 1].end)) return `${name}: your two time ranges overlap. Move the second one later.`;
  }
  return null;
}

const weekdays = (range: Range): DayState[] => DAYS.map((_, i) => ({ on: i < 5, ranges: i < 5 ? [{ ...range }] : [] }));
export const PRESETS: Array<{ id: string; label: string; build: (current: DayState[]) => DayState[] }> = [
  { id: "office", label: "Mon–Fri 9–5", build: () => weekdays({ start: "09:00", end: "17:00" }) },
  { id: "mornings", label: "Mornings 9–1", build: () => weekdays({ start: "09:00", end: "13:00" }) },
  { id: "evenings", label: "Evenings 5–9", build: () => weekdays({ start: "17:00", end: "21:00" }) },
];

/** Monday's hours on every weekday (Saturday and Sunday are left as they are). */
export function copyMonday(days: DayState[]): DayState[] {
  return days.map((d, i) => (i >= 1 && i <= 4 ? { on: days[0].on, ranges: days[0].ranges.map((r) => ({ ...r })) } : d));
}

/** A sensible second shift after a break: an hour after the first ends, three hours long (kept inside the day). */
export function secondShift(ranges: Range[]): Range {
  const last = ranges.length ? Math.max(...ranges.map((r) => minutesOf(r.end))) : 13 * 60;
  const start = Math.min(last + 60, 21 * 60);
  return { start: timeOf(start), end: timeOf(Math.min(start + 180, 23 * 60 + 45)) };
}
