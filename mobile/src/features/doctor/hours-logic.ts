import type { AvailabilityWindow } from "./types";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** "09:00:00" or "09:00" to "09:00". */
export const hhmm = (value: string) => value.slice(0, 5);
export const minutes = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};

export type Draft = { weekday: number; start: string; end: string; slot: number };

/** The first thing wrong with a new window (or null): it must end after it starts and not overlap one on that day. */
export function windowProblem(draft: Draft, existing: AvailabilityWindow[]): string | null {
  if (!draft.start || !draft.end) return "Set a start and an end time.";
  const start = minutes(draft.start);
  const end = minutes(draft.end);
  if (end <= start) return "A window must end after it starts.";
  if (end - start < draft.slot) return "The window is shorter than one appointment.";
  const same = existing.filter((w) => w.weekday === draft.weekday);
  if (same.length >= 4) return "At most four windows a day.";
  if (same.some((w) => start < minutes(w.end_time) && minutes(w.start_time) < end))
    return "It overlaps another window that day.";
  return null;
}

export const sortWindows = (windows: AvailabilityWindow[]) =>
  [...windows].sort((a, b) => a.weekday - b.weekday || minutes(a.start_time) - minutes(b.start_time));
