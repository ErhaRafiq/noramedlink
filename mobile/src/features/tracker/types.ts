/** Shapes of the health tracker endpoints (backend/schemas.py). The website's lib/types.ts has the same ones. */

export type TrackerKind = "bp" | "sugar" | "weight";
export type SugarContext = "fasting" | "after_meal" | "random";
export type Category = { key: string; label: string; tone: "ok" | "watch" | "high" | "urgent" | "info" };
export type Warning = { code: string; level: "urgent" | "advice"; title: string; text: string };
export type Reading = {
  id: number | null;
  kind: "bp" | "sugar";
  systolic: number | null;
  diastolic: number | null;
  glucose_mg_dl: number | null;
  context: SugarContext | null;
  context_label: string | null;
  measured_at: string;
  note: string | null;
  earlier_entry: boolean;
  category: Category | null;
};
export type ReadingInput =
  { kind: "bp"; systolic: number; diastolic: number } | { kind: "sugar"; glucose_mg_dl: number; context: SugarContext };
export type TrackerSettings = {
  share_with_doctors: boolean;
  remind_bp: boolean;
  remind_sugar: boolean;
  remind_weight: boolean;
};
export type TrackerToday = {
  last: Reading | null;
  logged_today: boolean;
  warnings: Warning[];
  paused_note: string | null;
};
export type WeightToday = {
  last_kg: number | null;
  last_date: string | null;
  height_cm: number | null;
  bmi: number | null;
  band: Category | null;
  band_note: string | null;
  logged_today: boolean;
  warnings: Warning[];
};
export type TrackerOverview = {
  pregnant: boolean;
  pregnancy_note: string | null;
  advisory_note: string;
  settings: TrackerSettings;
  bp: TrackerToday;
  sugar: TrackerToday;
  weight: WeightToday;
};
export type Stats = {
  count: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  percent_in_range: number | null;
  average_diastolic: number | null;
  highest_diastolic: number | null;
  lowest_diastolic: number | null;
};
export type Point = {
  at: string;
  systolic: number | null;
  diastolic: number | null;
  value: number | null;
  context: SugarContext | null;
};
export type Trend = { kind: TrackerKind; days: 7 | 30 | 90; points: Point[]; stats: Stats; paused_note: string | null };
export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
