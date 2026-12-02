import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { reportsApi } from "./api";
import type { ReportFilters } from "./types";

export const reportKeys = {
  all: ["reports"] as const,
  list: (filters: ReportFilters) => ["reports", "list", filters] as const,
  tiles: ["reports", "tiles"] as const,
  one: (id: number) => ["reports", "one", id] as const,
  explanation: (id: number) => ["reports", "explanation", id] as const,
  flags: ["reports", "flags"] as const,
};

export function useReportList(filters: ReportFilters) {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: reportKeys.list(filters),
    queryFn: ({ pageParam, signal }) => reportsApi.list(api, filters, pageParam, signal),
    initialPageParam: 0,
    placeholderData: keepPreviousData, // while a new search or filter loads, the last results stay on screen
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
  });
}

export function useDepartments() {
  const api = useApi();
  return useQuery({
    queryKey: reportKeys.tiles,
    queryFn: ({ signal }) => reportsApi.tiles(api, signal),
    staleTime: 5 * 60_000,
  });
}

export function useReport(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: reportKeys.one(id),
    queryFn: ({ signal }) => reportsApi.one(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useExplanation(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: reportKeys.explanation(id),
    queryFn: ({ signal }) => reportsApi.explanation(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
    staleTime: 10 * 60_000,
  });
}

export function useHealthFlags() {
  const api = useApi();
  return useQuery({ queryKey: reportKeys.flags, queryFn: ({ signal }) => reportsApi.flags(api, signal) });
}
