import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { cycleApi } from "./api";

export const cycleKeys = {
  overview: ["cycle", "overview"] as const,
  periods: ["cycle", "periods"] as const,
  calendar: ["cycle", "calendar"] as const,
  log: ["cycle", "log"] as const,
};

/** Does this person have cycle tracking? Fails closed: an error means no entry in the menu. */
export function useCycleOverview() {
  const api = useApi();
  return useQuery({
    queryKey: cycleKeys.overview,
    queryFn: ({ signal }) => cycleApi.overview(api, signal),
    retry: false,
  });
}

export function useCyclePeriods() {
  const api = useApi();
  return useQuery({ queryKey: cycleKeys.periods, queryFn: ({ signal }) => cycleApi.periods(api, signal) });
}

export function useCycleCalendar(month: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...cycleKeys.calendar, month],
    queryFn: ({ signal }) => cycleApi.calendar(api, month, signal),
  });
}

export function useCycleLog(day: string) {
  const api = useApi();
  return useQuery({ queryKey: [...cycleKeys.log, day], queryFn: ({ signal }) => cycleApi.log(api, day, signal) });
}

/** After any change everything cycle-related is read again (a period changes the calendar, averages and warnings). */
export function useRefreshCycle() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["cycle"] });
}
