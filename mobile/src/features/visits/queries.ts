import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { visitsApi } from "./api";
import { isLive } from "./logic";

export const visitKeys = {
  list: ["visits", "list"] as const,
  one: (id: number) => ["visits", "one", id] as const,
  checklist: ["visits", "checklist"] as const,
  legacy: ["visits", "legacy"] as const,
};

/** While a visit is live the screen asks again every few seconds, so the patient sees each step as the doctor takes it. */
export const POLL_MS = 8000;

export function useVisits() {
  const api = useApi();
  return useQuery({
    queryKey: visitKeys.list,
    queryFn: ({ signal }) => visitsApi.list(api, 0, signal),
    refetchInterval: (query) => (query.state.data?.items.some(isLive) ? POLL_MS : false),
  });
}

export function useVisit(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: visitKeys.one(id),
    queryFn: ({ signal }) => visitsApi.one(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
    refetchInterval: (query) => (query.state.data && isLive(query.state.data) ? POLL_MS : false),
  });
}

export function useChecklist() {
  const api = useApi();
  return useQuery({
    queryKey: visitKeys.checklist,
    queryFn: ({ signal }) => visitsApi.checklist(api, signal),
    staleTime: 10 * 60_000,
  });
}

export function useLegacy() {
  const api = useApi();
  return useQuery({ queryKey: visitKeys.legacy, queryFn: ({ signal }) => visitsApi.legacy(api, signal) });
}

export function useRefreshVisits() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["visits"] });
}
