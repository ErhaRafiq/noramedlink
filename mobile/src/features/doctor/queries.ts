import { useQuery } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { doctorApi } from "./api";

export const doctorKeys = {
  overview: ["doctor", "overview"] as const,
  record: (id: number) => ["doctor", "record", id] as const,
  body: (id: number) => ["doctor", "body", id] as const,
  prescriptions: (id: number) => ["doctor", "prescriptions", id] as const,
  availability: ["doctor", "availability"] as const,
};

export function useOverview() {
  const api = useApi();
  return useQuery({
    queryKey: doctorKeys.overview,
    queryFn: ({ signal }) => doctorApi.overview(api, signal),
    staleTime: 15_000,
  });
}

export function usePatientRecord(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: doctorKeys.record(id),
    queryFn: ({ signal }) => doctorApi.healthRecord(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });
}

export function usePatientBody(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: doctorKeys.body(id),
    queryFn: ({ signal }) => doctorApi.bodySummary(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });
}

export function usePrescriptions(id: number) {
  const api = useApi();
  return useQuery({
    queryKey: doctorKeys.prescriptions(id),
    queryFn: ({ signal }) => doctorApi.prescriptions(api, id, signal),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });
}

export function useAvailability() {
  const api = useApi();
  return useQuery({ queryKey: doctorKeys.availability, queryFn: ({ signal }) => doctorApi.availability(api, signal) });
}
