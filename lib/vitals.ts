/** Labels and small helpers for the health tracker. The ranges themselves live on the server (vitals_rules.py). */

import type { BadgeTone } from "@/components/ui/badge";
import type { SugarContext, VitalCategory, VitalReading, VitalsKind } from "./types";

export const TRACKERS: Array<{ kind: VitalsKind; label: string }> = [
  { kind: "bp", label: "Blood pressure" },
  { kind: "sugar", label: "Blood sugar" },
  { kind: "weight", label: "Weight and BMI" },
];

export const SUGAR_CONTEXTS: Array<{ value: SugarContext; label: string }> = [
  { value: "fasting", label: "Fasting" },
  { value: "after_meal", label: "2 hours after a meal" },
  { value: "random", label: "Random" },
];

export const WINDOWS = [7, 30, 90] as const;

export function toneOf(category: VitalCategory | null): BadgeTone {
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

export function describeReading(reading: VitalReading): string {
  return reading.kind === "bp" ? `${reading.systolic}/${reading.diastolic} mmHg` : `${reading.glucose_mg_dl} mg/dL`;
}

export function whenText(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
