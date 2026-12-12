import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { trackerApi } from "./api";
import type { TrackerKind } from "./types";

export const trackerKeys = {
  overview: ["tracker", "overview"] as const,
  trend: ["tracker", "trend"] as const,
  readings: ["tracker", "readings"] as const,
};

export function useTrackerOverview() {
  const api = useApi();
  return useQuery({ queryKey: trackerKeys.overview, queryFn: ({ signal }) => trackerApi.overview(api, signal) });
}

export function useTrackerTrend(kind: TrackerKind, days: 7 | 30 | 90) {
  const api = useApi();
  return useQuery({
    queryKey: [...trackerKeys.trend, kind, days],
    queryFn: ({ signal }) => trackerApi.trend(api, kind, days, signal),
  });
}

export function useTrackerReadings(kind: "bp" | "sugar") {
  const api = useApi();
  return useQuery({
    queryKey: [...trackerKeys.readings, kind],
    queryFn: ({ signal }) => trackerApi.readings(api, kind, signal),
  });
}

/** After any change everything in the tracker is read again (a reading changes the card, chart and warnings). */
export function useRefreshTracker() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["tracker"] });
}
