import { useQuery } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { visitApi } from "./visit-api";

export const POLL_MS = 10_000;
export const visitKeys = {
  offers: ["doctor", "visit-offers"] as const,
  visits: ["doctor", "visits"] as const,
  settings: ["doctor", "visit-settings"] as const,
};

/** Offers are asked for again every few seconds: each has a short window and then goes to the next doctor. */
export function useOffers() {
  const api = useApi();
  return useQuery({
    queryKey: visitKeys.offers,
    queryFn: ({ signal }) => visitApi.offers(api, signal),
    refetchInterval: POLL_MS,
  });
}

export function useDoctorVisits() {
  const api = useApi();
  return useQuery({
    queryKey: visitKeys.visits,
    queryFn: ({ signal }) => visitApi.visits(api, signal),
    refetchInterval: POLL_MS,
  });
}

export function useVisitSettings() {
  const api = useApi();
  return useQuery({ queryKey: visitKeys.settings, queryFn: ({ signal }) => visitApi.settings(api, signal) });
}

const ENDED = new Set(["closed", "cancelled", "declined", "no_doctor_found", "expired", "referred_emergency"]);
export const isOpenVisit = (status: string) => !ENDED.has(status);
