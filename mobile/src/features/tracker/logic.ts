/** Small pure helpers for the health tracker screen. The ranges and warnings come from the server. */

import type { BadgeTone } from "@/components/ui/Badge";
import type { Category, Reading, ReadingInput, SugarContext } from "./types";

export const TRACKERS = [
  { value: "bp", label: "Pressure" },
  { value: "sugar", label: "Sugar" },
  { value: "weight", label: "Weight" },
] as const;

export const SUGAR_CONTEXTS: { value: SugarContext; label: string }[] = [
  { value: "fasting", label: "Fasting" },
  { value: "after_meal", label: "After a meal" },
  { value: "random", label: "Random" },
];

export const WINDOWS = [7, 30, 90] as const;

export function toneOf(category: Category | null): BadgeTone {
  switch (category?.tone) {
    case "ok":
      return "success";
    case "watch":
      return "warning";
    case "high":
    case "urgent":
      return "danger";
    default:
      return "neutral";
  }
}

export function describeReading(reading: Reading): string {
  return reading.kind === "bp" ? `${reading.systolic}/${reading.diastolic} mmHg` : `${reading.glucose_mg_dl} mg/dL`;
}

/** What is wrong with a typed blood pressure, or null; mirrors the server's checks so a typo never leaves the phone. */
export function validatePressure(top: string, bottom: string): string | null {
  const systolic = Number(top);
  const diastolic = Number(bottom);
  if (!top.trim() || !bottom.trim() || !Number.isInteger(systolic) || !Number.isInteger(diastolic)) {
    return "Enter both numbers, for example 120 and 80.";
  }
  if (systolic < 50 || systolic > 300 || diastolic < 30 || diastolic > 200)
    return "Check the numbers: they look out of range.";
  if (systolic <= diastolic) return "The upper number must be higher than the lower number.";
  return null;
}

export function validateSugar(value: string): string | null {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) && n >= 20 && n <= 600
    ? null
    : "Enter your sugar in mg/dL, for example 110.";
}

export function validateWeight(value: string): string | null {
  const n = Number(value);
  return value.trim() && Number.isFinite(n) && n >= 2 && n <= 350 ? null : "Enter your weight in kg, for example 64.5.";
}

export function pressureInput(top: string, bottom: string): ReadingInput {
  return { kind: "bp", systolic: Number(top), diastolic: Number(bottom) };
}

export function sugarInput(value: string, context: SugarContext): ReadingInput {
  return { kind: "sugar", glucose_mg_dl: Number(value), context };
}
