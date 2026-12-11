/** Shapes of the cycle tracking endpoints (backend/schemas.py). The website's lib/types.ts has the same ones. */

export type CyclePeriod = {
  id: number;
  start_date: string;
  end_date: string | null;
  length_days: number | null;
  ongoing: boolean;
};
export type CycleSettings = { usual_cycle_length: number; usual_period_length: number; share_with_doctors: boolean };
export type CyclePrediction = {
  next_period: string;
  range_start: string;
  range_end: string;
  ovulation: string;
  fertile_start: string;
  fertile_end: string;
  cycle_length: number;
  confidence: "low" | "medium" | "high";
  based_on_cycles: number;
};
export type CycleAverages = {
  cycles_counted: number;
  cycle_length: number | null;
  period_length: number | null;
  shortest_cycle: number | null;
  longest_cycle: number | null;
  variation_days: number | null;
  regularity: "regular" | "irregular" | null;
};
export type CycleWarning = { code: string; text: string };
export type CycleOverview = {
  available: boolean;
  set_up: boolean;
  paused: boolean;
  today_date: string | null;
  settings: CycleSettings | null;
  today: { kind: string; headline: string; cycle_day: number | null; phase: string | null; days: number | null } | null;
  prediction: CyclePrediction | null;
  averages: CycleAverages | null;
  warnings: CycleWarning[];
  current_period: CyclePeriod | null;
  last_period_start: string | null;
  note: string | null;
};
export type CycleCalendarDay = {
  day: string;
  period: boolean;
  predicted_period: boolean;
  fertile: boolean;
  ovulation: boolean;
  logged: boolean;
  flow: string | null;
};
export type CycleCalendar = { month: string; paused: boolean; days: CycleCalendarDay[] };
export type CycleDayLog = {
  log_date: string;
  flow: string | null;
  symptoms: string[];
  moods: string[];
  temperature_c: number | null;
  note: string | null;
};
export type CycleDayLogInput = Omit<CycleDayLog, "log_date">;
export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
