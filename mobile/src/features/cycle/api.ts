import type { ApiClient } from "@/lib/api/client";
import type {
  CycleCalendar,
  CycleDayLog,
  CycleDayLogInput,
  CycleOverview,
  CyclePeriod,
  CycleSettings,
  Page,
} from "./types";

type Message = { message: string };
type SettingsInput = Pick<CycleSettings, "usual_cycle_length" | "usual_period_length"> & {
  share_with_doctors?: boolean;
  last_period_start?: string | null;
};

export const cycleApi = {
  overview: (api: ApiClient, signal?: AbortSignal) => api.get<CycleOverview>("/patient/cycle/overview", { signal }),
  saveSettings: (api: ApiClient, body: SettingsInput) => api.put<CycleOverview>("/patient/cycle/settings", body),
  startToday: (api: ApiClient) => api.post<CycleOverview>("/patient/cycle/periods/start", {}),
  endToday: (api: ApiClient) => api.post<CycleOverview>("/patient/cycle/periods/end", {}),
  periods: (api: ApiClient, signal?: AbortSignal) =>
    api.get<Page<CyclePeriod>>("/patient/cycle/periods", { signal, query: { limit: 24 } }),
  addPeriod: (api: ApiClient, body: { start_date: string; end_date?: string | null }) =>
    api.post<CyclePeriod>("/patient/cycle/periods", body),
  removePeriod: (api: ApiClient, id: number) => api.delete<Message>(`/patient/cycle/periods/${id}`),
  calendar: (api: ApiClient, month: string, signal?: AbortSignal) =>
    api.get<CycleCalendar>("/patient/cycle/calendar", { signal, query: { month } }),
  log: (api: ApiClient, day: string, signal?: AbortSignal) =>
    api.get<CycleDayLog | null>(`/patient/cycle/logs/${day}`, { signal }),
  saveLog: (api: ApiClient, day: string, body: CycleDayLogInput) =>
    api.put<CycleDayLog | null>(`/patient/cycle/logs/${day}`, body),
  deleteAll: (api: ApiClient) => api.delete<Message>("/patient/cycle/data"),
};
