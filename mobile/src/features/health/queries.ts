import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { healthApi } from "./api";

/** One cache key per kind of data, so a change in one screen refreshes every screen that shows it. */
export const keys = {
  profile: ["profile"] as const,
  record: ["health-record"] as const,
  options: ["health-options"] as const,
  bodySummary: ["body", "summary"] as const,
  bodyHistory: ["body", "history"] as const,
  vitals: ["vitals"] as const,
  medications: ["medications"] as const,
  remindersToday: ["reminders", "today"] as const,
};

export function useProfile() {
  const api = useApi();
  return useQuery({ queryKey: keys.profile, queryFn: ({ signal }) => healthApi.profile(api, signal) });
}

export function useHealthRecord() {
  const api = useApi();
  return useQuery({ queryKey: keys.record, queryFn: ({ signal }) => healthApi.healthRecord(api, signal) });
}

export function useHealthOptions() {
  const api = useApi();
  return useQuery({
    queryKey: keys.options,
    queryFn: ({ signal }) => healthApi.healthOptions(api, signal),
    staleTime: 60 * 60_000,
  });
}

export function useBodySummary() {
  const api = useApi();
  return useQuery({ queryKey: keys.bodySummary, queryFn: ({ signal }) => healthApi.bodySummary(api, signal) });
}

export function useBodyHistory() {
  const api = useApi();
  return useQuery({ queryKey: keys.bodyHistory, queryFn: ({ signal }) => healthApi.bodyHistory(api, signal) });
}

export function useVitals() {
  const api = useApi();
  return useQuery({ queryKey: keys.vitals, queryFn: ({ signal }) => healthApi.vitals(api, signal) });
}

export function useMedications() {
  const api = useApi();
  return useQuery({ queryKey: keys.medications, queryFn: ({ signal }) => healthApi.medications(api, signal) });
}

export function useRemindersToday() {
  const api = useApi();
  return useQuery({ queryKey: keys.remindersToday, queryFn: ({ signal }) => healthApi.remindersToday(api, signal) });
}

/** Refreshes the named kinds of data after a change. */
export function useRefresh() {
  const client = useQueryClient();
  return (...which: (readonly string[])[]) =>
    Promise.all(which.map((queryKey) => client.invalidateQueries({ queryKey })));
}
