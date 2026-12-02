import type { ApiClient } from "@/lib/api/client";
import type { Answer, AskTurn, DepartmentTile, Explanation, HealthFlags, Page, Report, ReportFilters } from "./types";

export const PAGE_SIZE = 15;
/** Reading a photo or a PDF takes the server a while (OCR, then the summary). */
export const UPLOAD_TIMEOUT_MS = 180_000;

export type Message = { message: string };

export const reportsApi = {
  list: (api: ApiClient, filters: ReportFilters, offset: number, signal?: AbortSignal) =>
    api.get<Page<Report>>("/patient/reports", {
      signal,
      query: {
        limit: PAGE_SIZE,
        offset,
        q: filters.q.trim(),
        department: filters.department,
        validation_status: filters.status,
      },
    }),
  tiles: (api: ApiClient, signal?: AbortSignal) => api.get<DepartmentTile[]>("/patient/reports/tiles", { signal }),
  one: (api: ApiClient, id: number, signal?: AbortSignal) => api.get<Report>(`/patient/reports/${id}`, { signal }),
  upload: (api: ApiClient, form: FormData) =>
    api.post<Report>("/patient/reports/upload", form, { timeoutMs: UPLOAD_TIMEOUT_MS }),
  update: (api: ApiClient, id: number, body: { title?: string; department?: string; extracted_text?: string }) =>
    api.patch<Report>(`/patient/reports/${id}`, body, { timeoutMs: UPLOAD_TIMEOUT_MS }),
  readAgain: (api: ApiClient, id: number) =>
    api.post<Report>(`/patient/reports/${id}/regenerate-ocr`, undefined, { timeoutMs: UPLOAD_TIMEOUT_MS }),
  remove: (api: ApiClient, id: number) => api.delete<Message>(`/patient/reports/${id}`),
  explanation: (api: ApiClient, id: number, signal?: AbortSignal) =>
    api.get<Explanation>(`/patient/reports/${id}/explanation`, { signal, timeoutMs: 60_000 }),
  ask: (api: ApiClient, id: number, body: { question: string; topic?: string; history: AskTurn[] }) =>
    api.post<Answer>(`/patient/reports/${id}/ask`, body, { timeoutMs: 60_000 }),
  flags: (api: ApiClient, signal?: AbortSignal) => api.get<HealthFlags>("/patient/health-flags", { signal }),
};

/** The signed link as a full address the phone can open. Embedded images (data:) are returned as they are. */
export function fileAddress(apiUrl: string, accessUrl: string | null): string | null {
  if (!accessUrl) return null;
  if (accessUrl.startsWith("data:") || /^https?:\/\//.test(accessUrl)) return accessUrl;
  return `${apiUrl.replace(/\/+$/, "")}/${accessUrl.replace(/^\/+/, "")}`;
}
