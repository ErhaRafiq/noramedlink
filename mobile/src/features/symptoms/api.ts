import type { ApiClient } from "@/lib/api/client";
import type { SymptomCheck } from "./types";

export const symptomsApi = {
  check: (api: ApiClient, text: string) => api.post<SymptomCheck>("/symptoms/check", { text }, { timeoutMs: 30_000 }),
};
