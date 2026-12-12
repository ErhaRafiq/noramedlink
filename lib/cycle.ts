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
