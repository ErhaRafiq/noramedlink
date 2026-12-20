import type { ApiClient } from "@/lib/api/client";
import type { Page, PatientDiagnosis, TestOrder } from "./types";

export const diagnosesApi = {
  list: (api: ApiClient, signal?: AbortSignal) =>
    api.get<Page<PatientDiagnosis>>("/patient/diagnoses", { signal, query: { limit: 50 } }),
  tests: (api: ApiClient, signal?: AbortSignal) =>
    api.get<Page<TestOrder>>("/patient/tests", { signal, query: { limit: 100 } }),
  testsSeen: (api: ApiClient) => api.post<{ ok: boolean }>("/patient/tests/seen"),
  markDone: (api: ApiClient, id: number) => api.post<TestOrder>(`/patient/tests/${id}/done`),
};
