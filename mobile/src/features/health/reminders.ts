import type { MedicationSchedule, MedicineReminder } from "./types";

export type ReminderRepeat = "once" | "daily";

/** The wording stored with the reminder on the server (a free-text field the website also uses). */
export const REPEAT_LABEL: Record<ReminderRepeat, string> = { once: "Once", daily: "Every day, on this phone" };

/** The next time the clock reads HH:MM: today if that is still ahead, otherwise tomorrow. */
export function nextOccurrence(time: string, now: Date): Date | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  if (hour > 23 || minute > 59) return null;
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

export type ReminderForm = { medicationId: number | null; time: string; repeat: ReminderRepeat };
export type ReminderErrors = Partial<Record<"medicationId" | "time", string>>;

export function validateReminder(form: ReminderForm, now = new Date()): ReminderErrors {
  const errors: ReminderErrors = {};
  if (!form.medicationId) errors.medicationId = "Choose the medicine.";
  if (nextOccurrence(form.time, now) === null) errors.time = "Choose a time.";
  return errors;
}

export type MedicationForm = {
  medicineName: string;
  dosage: string;
  instructions: string;
  startDate: string;
  endDate: string;
};
export type MedicationErrors = Partial<Record<keyof MedicationForm, string>>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateMedication(form: MedicationForm): MedicationErrors {
  const errors: MedicationErrors = {};
  if (!form.medicineName.trim()) errors.medicineName = "Enter the name of the medicine.";
  if (!form.dosage.trim()) errors.dosage = "Enter the dose, for example 500 mg.";
  if (!DATE.test(form.startDate)) errors.startDate = "Choose the first day.";
  if (form.endDate && !DATE.test(form.endDate)) errors.endDate = "Choose a valid last day.";
  else if (form.endDate && DATE.test(form.startDate) && form.endDate < form.startDate)
    errors.endDate = "The last day cannot be before the first day.";
  return errors;
}

export function medicationPayload(form: MedicationForm) {
  return {
    medicineName: form.medicineName.trim(),
    dosage: form.dosage.trim(),
    instructions: form.instructions.trim() || null,
    startDate: form.startDate,
    endDate: form.endDate || null,
  };
}

/** A medicine that has not ended: no end date, or an end date today or later. */
export function isCurrent(medication: MedicationSchedule, today: string): boolean {
  if (medication.status.toUpperCase() === "COMPLETED" || medication.status.toUpperCase() === "STOPPED") return false;
  return !medication.end_date || medication.end_date >= today;
}

const STATUS_ORDER: Record<string, number> = { DUE_NOW: 0, UPCOMING: 1, MISSED: 2, TAKEN: 3, SKIPPED: 4 };

/** Doses that need attention first (due now, then upcoming), then the ones already dealt with. */
export function sortReminders(reminders: MedicineReminder[]): MedicineReminder[] {
  return [...reminders].sort(
    (a, b) =>
      (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) ||
      +new Date(a.reminder_time) - +new Date(b.reminder_time),
  );
}

export const STATUS_LABEL: Record<
  string,
  { label: string; tone: "info" | "success" | "warning" | "danger" | "neutral" }
> = {
  UPCOMING: { label: "Upcoming", tone: "info" },
  DUE_NOW: { label: "Due now", tone: "warning" },
  TAKEN: { label: "Taken", tone: "success" },
  MISSED: { label: "Missed", tone: "danger" },
  SKIPPED: { label: "Skipped", tone: "neutral" },
};
