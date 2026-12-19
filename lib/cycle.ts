/** Fixed lists and date helpers for cycle tracking. The lists mirror backend/services/cycle_rules.py. */

export const FLOWS = [
  { value: "spotting", label: "Spotting" },
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium" },
  { value: "heavy", label: "Heavy" },
] as const;

export const SYMPTOMS = [
  { value: "cramps", label: "Cramps" },
  { value: "headache", label: "Headache" },
  { value: "bloating", label: "Bloating" },
  { value: "breast_tenderness", label: "Breast tenderness" },
  { value: "back_pain", label: "Back pain" },
  { value: "acne", label: "Acne" },
  { value: "nausea", label: "Nausea" },
  { value: "fatigue", label: "Fatigue" },
  { value: "cravings", label: "Cravings" },
  { value: "insomnia", label: "Trouble sleeping" },
  { value: "diarrhea", label: "Diarrhea" },
  { value: "constipation", label: "Constipation" },
] as const;

export const MOODS = [
  { value: "happy", label: "Happy" },
  { value: "calm", label: "Calm" },
  { value: "energetic", label: "Energetic" },
  { value: "sensitive", label: "Sensitive" },
  { value: "anxious", label: "Anxious" },
  { value: "irritable", label: "Irritable" },
  { value: "sad", label: "Sad" },
  { value: "mood_swings", label: "Mood swings" },
] as const;

export const PHASE_LABEL: Record<string, string> = {
  menstrual: "Period",
  follicular: "Follicular phase",
  fertile: "Fertile window",
  ovulation: "Estimated ovulation",
  luteal: "Luteal phase",
  late: "Period is late",
};

export const CONFIDENCE_LABEL = { low: "Low confidence", medium: "Medium confidence", high: "High confidence" } as const;

/** "2026-03-07" for a Date, using its own local calendar (never toISOString, which shifts by the UTC offset). */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function monthKey(date: Date): string {
  return isoDate(date).slice(0, 7);
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return monthKey(new Date(year, number - 1 + by, 1));
}

/** "7 Mar 2026" from an ISO date, without a timezone shift. */
export function prettyDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function monthTitle(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export const DISCHARGE = [
  { value: "dry", label: "Dry" },
  { value: "sticky", label: "Sticky" },
  { value: "creamy", label: "Creamy" },
  { value: "watery", label: "Watery" },
  { value: "egg_white", label: "Egg-white" },
] as const;
export const SLEEP = [
  { value: "poor", label: "Poor" },
  { value: "okay", label: "Okay" },
  { value: "good", label: "Good" },
] as const;
export const ENERGY = [
  { value: "low", label: "Low" },
  { value: "okay", label: "Okay" },
  { value: "high", label: "High" },
] as const;
export const LH_TEST = [
  { value: "negative", label: "Negative" },
  { value: "positive", label: "Positive" },
] as const;
export const GOALS = [
  { value: "track", label: "Just track my cycle", hint: "See patterns and when to expect my next period." },
  { value: "conceive", label: "Understand my fertile window", hint: "An estimate only. It cannot be used to plan or prevent a pregnancy." },
  { value: "health", label: "Keep an eye on my health", hint: "Notice changes worth mentioning to a doctor." },
] as const;

/** The whole days from one ISO date to another (b - a), with no timezone shift. */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

/** Ring segments for a cycle of `length` days, as [start, end) day offsets from the first day of the period. */
export function ringSegments(length: number, periodLength: number, fertileStart: number | null, fertileEnd: number | null) {
  const period = Math.min(periodLength, length);
  const segments: { key: "period" | "follicular" | "fertile" | "luteal"; from: number; to: number }[] = [{ key: "period", from: 0, to: period }];
  if (fertileStart !== null && fertileEnd !== null && fertileStart >= period && fertileEnd < length) {
    if (fertileStart > period) segments.push({ key: "follicular", from: period, to: fertileStart });
    segments.push({ key: "fertile", from: fertileStart, to: fertileEnd + 1 });
    if (fertileEnd + 1 < length) segments.push({ key: "luteal", from: fertileEnd + 1, to: length });
  } else if (period < length) {
    segments.push({ key: "luteal", from: period, to: length });
  }
  return segments;
}
