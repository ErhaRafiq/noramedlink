import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { doctorCareApi, type DiagnosisInput, type Urgency } from "./api";

const keys = {
  diagnoses: (p: number) => ["doctor-care", "diagnoses", p] as const,
  tests: (p: number) => ["doctor-care", "tests", p] as const,
  catalogue: ["doctor-care", "catalogue"] as const,
};

export function useDoctorDiagnoses(patientId: number) {
  const api = useApi();
  return useQuery({
    queryKey: keys.diagnoses(patientId),
    queryFn: ({ signal }) => doctorCareApi.diagnoses(api, patientId, signal),
  });
}
export function useDoctorTests(patientId: number) {
  const api = useApi();
  return useQuery({
    queryKey: keys.tests(patientId),
    queryFn: ({ signal }) => doctorCareApi.tests(api, patientId, signal),
  });
}
export function useCatalogue() {
  const api = useApi();
  return useQuery({
    queryKey: keys.catalogue,
    queryFn: ({ signal }) => doctorCareApi.catalogue(api, signal),
    staleTime: 3_600_000,
  });
}

export function useDiagnosisActions(patientId: number) {
  const api = useApi();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: keys.diagnoses(patientId) });
  return {
    create: useMutation({
      mutationFn: (input: DiagnosisInput) => doctorCareApi.createDiagnosis(api, patientId, input),
      onSuccess: refresh,
    }),
    publish: useMutation({ mutationFn: (id: number) => doctorCareApi.publish(api, patientId, id), onSuccess: refresh }),
    resolve: useMutation({ mutationFn: (id: number) => doctorCareApi.resolve(api, patientId, id), onSuccess: refresh }),
  };
}

export function useTestActions(patientId: number) {
  const api = useApi();
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: keys.tests(patientId) });
  return {
    suggest: useMutation({
      mutationFn: (t: { name: string; reason: string; urgency: Urgency; prep: string | null }) =>
        doctorCareApi.suggest(api, patientId, t),
      onSuccess: refresh,
    }),
    cancel: useMutation({
      mutationFn: (id: number) => doctorCareApi.cancelTest(api, patientId, id),
      onSuccess: refresh,
    }),
  };
}
