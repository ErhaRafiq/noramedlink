import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";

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

/** The "real clinics near you" list for a place and an optional specialty group, 20 at a time, nearest first. Read-only. */
export function useClinics(place: { latitude: number; longitude: number } | null, specialty?: string) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: ["visits", "clinics", place?.latitude ?? null, place?.longitude ?? null, specialty ?? ""] as const,
    queryFn: ({ pageParam, signal }) => visitsApi.clinics(api, place!, { specialty, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.offset + last.items.length < last.total ? last.offset + last.items.length : undefined,
    enabled: place !== null,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}
