import type { BodyMeasurementInput } from "./types";
import { isPastDate } from "@/features/auth/validation";

/** The same plausible ranges as the backend (services/body_measurements.py), which checks again. */
export const WEIGHT_RANGE_KG = [2, 350] as const;
export const HEIGHT_RANGE_CM = [40, 250] as const;
const KG_PER_LB = 0.45359237;

export type BodyForm = { weight: string; unit: "kg" | "lb"; height: string; date: string };
export type BodyErrors = Partial<Record<keyof BodyForm | "form", string>>;

export function toKg(value: number, unit: "kg" | "lb"): number {
  return Math.round((unit === "kg" ? value : value * KG_PER_LB) * 100) / 100;
}

function number(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : NaN;
}

export function validateBody(form: BodyForm, today = new Date()): BodyErrors {
  const errors: BodyErrors = {};
  const weight = number(form.weight);
  const height = number(form.height);
  if (weight === null && height === null) errors.form = "Enter a weight, a height, or both.";
  if (weight !== null) {
    const kg = Number.isNaN(weight) ? NaN : toKg(weight, form.unit);
    if (!(kg >= WEIGHT_RANGE_KG[0] && kg <= WEIGHT_RANGE_KG[1])) {
      errors.weight = `That weight is not possible. Enter between ${WEIGHT_RANGE_KG[0]} and ${WEIGHT_RANGE_KG[1]} kg (or the same in lb).`;
    }
  }
  if (height !== null && !(height >= HEIGHT_RANGE_CM[0] && height <= HEIGHT_RANGE_CM[1])) {
    errors.height = `That height is not possible. Enter between ${HEIGHT_RANGE_CM[0]} and ${HEIGHT_RANGE_CM[1]} cm.`;
  }
  if (form.date && !isPastDate(form.date, today))
    errors.date = "Enter a date that is not in the future, as YYYY-MM-DD.";
  return errors;
}

export function bodyPayload(form: BodyForm): BodyMeasurementInput {
  const weight = number(form.weight);
  const height = number(form.height);
  return {
    ...(weight !== null ? { weight, weight_unit: form.unit } : {}),
    ...(height !== null ? { height_cm: height } : {}),
    ...(form.date ? { measured_on: form.date } : {}),
  };
}

export const BMI_EXPLAINER =
  "BMI is weight divided by height squared. It is a number, not a verdict: your doctor reads it with your age and history.";

export const PREGNANCY_LABEL = {
  pregnant: "Pregnant",
  not_pregnant: "Not pregnant",
  not_recorded: "Not recorded",
} as const;
