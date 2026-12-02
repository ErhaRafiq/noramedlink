import type { PatientVitals } from "./types";
import { formatShortDay } from "./format";

/** "120/80 mmHg" -> [120, 80]; anything else -> null. Same rule as the backend (routers/vitals.py). */
export function parsePressure(text: string): [number, number] | null {
  const match = /(\d{2,3})\s*\/\s*(\d{2,3})/.exec(text);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

export function parseSugar(text: string): number | null {
  const match = /(\d{2,3}(?:\.\d+)?)/.exec(text);
  return match ? Number(match[1]) : null;
}

export type VitalsForm = { systolic: string; diastolic: string; sugar: string };
export type VitalsErrors = Partial<Record<keyof VitalsForm, string>>;

// These ranges only catch typing mistakes ("1200" for "120"). They say nothing about whether a value is healthy.
const SYSTOLIC = [50, 300] as const;
const DIASTOLIC = [30, 200] as const;
const SUGAR = [20, 800] as const;

function whole(text: string): number | null {
  return /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;
}

export function validateVitals(form: VitalsForm): VitalsErrors {
  const errors: VitalsErrors = {};
  const sys = whole(form.systolic);
  const dia = whole(form.diastolic);
  if (sys === null || sys < SYSTOLIC[0] || sys > SYSTOLIC[1])
    errors.systolic = `Enter the upper number, between ${SYSTOLIC[0]} and ${SYSTOLIC[1]}.`;
  if (dia === null || dia < DIASTOLIC[0] || dia > DIASTOLIC[1])
    errors.diastolic = `Enter the lower number, between ${DIASTOLIC[0]} and ${DIASTOLIC[1]}.`;
  if (!errors.systolic && !errors.diastolic && sys !== null && dia !== null && dia >= sys) {
    errors.diastolic = "The lower number must be smaller than the upper number.";
  }
  const sugar = Number(form.sugar.trim());
  if (!form.sugar.trim() || !Number.isFinite(sugar) || sugar < SUGAR[0] || sugar > SUGAR[1]) {
    errors.sugar = `Enter the sugar level, between ${SUGAR[0]} and ${SUGAR[1]} mg/dL.`;
  }
  return errors;
}

/** The text the backend stores: "120/80" and "95" (no units: the screens say mmHg and mg/dL). */
export function vitalsPayload(form: VitalsForm): { blood_pressure: string; sugar_level: string } {
  return {
    blood_pressure: `${Number(form.systolic.trim())}/${Number(form.diastolic.trim())}`,
    sugar_level: String(Number(form.sugar.trim())),
  };
}

export type TrendPoint = { label: string; systolic: number | null; diastolic: number | null; sugar: number | null };

/** Oldest first, so a line reads left to right; at most the last 30 readings. */
export function vitalsTrend(history: PatientVitals[]): TrendPoint[] {
  return [...history]
    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
    .slice(-30)
    .map((entry) => {
      const pressure = parsePressure(entry.blood_pressure);
      return {
        label: formatShortDay(entry.created_at),
        systolic: pressure?.[0] ?? null,
        diastolic: pressure?.[1] ?? null,
        sugar: parseSugar(entry.sugar_level),
      };
    });
}

export function latestVitals(history: PatientVitals[]): PatientVitals | null {
  if (history.length === 0) return null;
  return history.reduce((newest, entry) =>
    +new Date(entry.created_at) > +new Date(newest.created_at) ? entry : newest,
  );
}
