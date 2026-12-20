import type { MedicineReminder } from "@/lib/types";

export const PERIODS = [
  { id: "morning", label: "Morning", hint: "5 am to 12 pm" },
  { id: "afternoon", label: "Afternoon", hint: "12 pm to 5 pm" },
  { id: "evening", label: "Evening", hint: "5 pm to 9 pm" },
  { id: "night", label: "Night", hint: "9 pm to 5 am" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

export function periodOf(iso: string): PeriodId {
  const hour = new Date(iso).getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

/** A steady colour per medicine, from its name (decoration only: it does not mean anything medical). */
export function medicineHue(name: string): number {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export const isDone = (r: MedicineReminder) => r.status === "TAKEN" || r.status === "SKIPPED";

/** A dose that is due or late: shown in soft amber, never alarm red. */
export function isLate(r: MedicineReminder, now: number) {
  return !isDone(r) && (r.status === "DUE_NOW" || r.status === "MISSED" || new Date(r.reminder_time).getTime() <= now);
}
