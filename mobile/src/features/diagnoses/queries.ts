import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { diagnosesApi } from "./api";

export const diagnosisKeys = { list: ["diagnoses"] as const, tests: ["tests"] as const };

export function useMyDiagnoses() {
  const api = useApi();
  return useQuery({ queryKey: diagnosisKeys.list, queryFn: ({ signal }) => diagnosesApi.list(api, signal) });
}

export function useMyTests() {
  const api = useApi();
  return useQuery({ queryKey: diagnosisKeys.tests, queryFn: ({ signal }) => diagnosesApi.tests(api, signal) });
}

export function useMarkTestDone() {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => diagnosesApi.markDone(api, id),
    onSuccess: () => client.invalidateQueries({ queryKey: diagnosisKeys.tests }),
  });
}

export function useTestsSeen() {
  const api = useApi();
  return useMutation({ mutationFn: () => diagnosesApi.testsSeen(api) });
}

export function useCareSummary() {
  const api = useApi();
  return useQuery({
    queryKey: ["care-summary"] as const,
    queryFn: ({ signal }) =>
      api.get<{ new_diagnoses: number; tests_to_do: number }>("/patient/care-summary", { signal }),
    staleTime: 30_000,
  });
}
