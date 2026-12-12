/** Fixed lists and small helpers for cycle tracking. The lists mirror backend/services/cycle_rules.py. */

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

export const CONFIDENCE_LABEL = {
  low: "Low confidence",
  medium: "Medium confidence",
  high: "High confidence",
} as const;

export function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export type LogForm = { flow: string | null; symptoms: string[]; moods: string[]; temperature: string; note: string };
export const EMPTY_LOG: LogForm = { flow: null, symptoms: [], moods: [], temperature: "", note: "" };

/** Checks the form the way the server will (temperature 34 to 42 °C, note up to 500 characters). */
export function validateLog(form: LogForm): string | null {
  if (form.temperature.trim() !== "") {
    const value = Number(form.temperature);
    if (Number.isNaN(value) || value < 34 || value > 42) return "Temperature must be between 34 and 42 °C.";
  }
  if (form.note.length > 500) return "A note can be up to 500 characters.";
  return null;
}

export function logPayload(form: LogForm) {
  const temp = form.temperature.trim();
  return {
    flow: form.flow,
    symptoms: form.symptoms,
    moods: form.moods,
    temperature_c: temp === "" ? null : Number(temp),
    note: form.note.trim() || null,
  };
}

/** The usual lengths, checked the way the server will. Returns an error text, or null. */
export function validateLengths(cycle: string, period: string): string | null {
  const c = Number(cycle);
  const p = Number(period);
  if (!Number.isInteger(c) || c < 15 || c > 90) return "Usual cycle length must be between 15 and 90 days.";
  if (!Number.isInteger(p) || p < 1 || p > 15) return "Usual period length must be between 1 and 15 days.";
  return null;
}

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return monthKey(new Date(year, number - 1 + by, 1));
}
