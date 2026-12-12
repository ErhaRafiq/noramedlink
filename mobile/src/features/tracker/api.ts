import type { ApiClient } from "@/lib/api/client";
import type { Page, Reading, ReadingInput, TrackerKind, TrackerOverview, TrackerSettings, Trend } from "./types";

type Message = { message: string };

export const trackerApi = {
  overview: (api: ApiClient, signal?: AbortSignal) =>
    api.get<TrackerOverview>("/patient/vitals-tracker/overview", { signal }),
  trend: (api: ApiClient, kind: TrackerKind, days: 7 | 30 | 90, signal?: AbortSignal) =>
    api.get<Trend>("/patient/vitals-tracker/trend", { signal, query: { kind, days } }),
  readings: (api: ApiClient, kind: "bp" | "sugar", signal?: AbortSignal) =>
    api.get<Page<Reading>>("/patient/vitals-tracker/readings", { signal, query: { kind, limit: 10 } }),
  addReading: (api: ApiClient, body: ReadingInput) => api.post<Reading>("/patient/vitals-tracker/readings", body),
  removeReading: (api: ApiClient, id: number) => api.delete<Message>(`/patient/vitals-tracker/readings/${id}`),
  saveSettings: (api: ApiClient, body: TrackerSettings) =>
    api.put<TrackerOverview>("/patient/vitals-tracker/settings", body),
  addWeight: (api: ApiClient, kg: number) =>
    api.post<unknown>("/patient/body-measurements", { weight: kg, weight_unit: "kg" }),
  deleteAll: (api: ApiClient) => api.delete<Message>("/patient/vitals-tracker/data"),
};
