import type { ApiClient } from "@/lib/api/client";

export type Severity = "mild" | "moderate" | "severe";
export type Urgency = "routine" | "soon" | "urgent";
export type Page<T> = { items: T[]; total: number };

export type DoctorDiagnosis = {
  id: number;
  doctor_name: string;
  status: "draft" | "published" | "resolved";
  mine: boolean;
  current: { title: string; severity: Severity; patient_summary: string; follow_up_date: string | null };
};
export type DoctorTest = {
  id: number;
  doctor_name: string;
  name: string;
  reason: string;
  urgency: Urgency;
  status: "suggested" | "done" | "cancelled";
  mine?: boolean;
};

export type DiagnosisInput = {
  title: string;
  icd_code: null;
  severity: Severity;
  patient_summary: string;
  notes_doc: { type: "doc"; content: unknown[] } | null;
  symptoms: string[];
  advice: string | null;
  follow_up_date: string | null;
  prescription_ids: number[];
  publish: boolean;
};

export const doctorCareApi = {
  diagnoses: (api: ApiClient, patientId: number, signal?: AbortSignal) =>
    api.get<Page<DoctorDiagnosis>>(`/doctor/patients/${patientId}/diagnoses`, { signal, query: { limit: 50 } }),
  createDiagnosis: (api: ApiClient, patientId: number, input: DiagnosisInput) =>
    api.post<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses`, input),
  publish: (api: ApiClient, patientId: number, id: number) =>
    api.post<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses/${id}/publish`),
  resolve: (api: ApiClient, patientId: number, id: number) =>
    api.post<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses/${id}/resolve`),
  tests: (api: ApiClient, patientId: number, signal?: AbortSignal) =>
    api.get<Page<DoctorTest>>(`/doctor/patients/${patientId}/tests`, { signal, query: { limit: 100 } }),
  catalogue: (api: ApiClient, signal?: AbortSignal) =>
    api.get<{ items: { name: string; prep: string }[]; note: string }>("/doctor/test-catalogue", { signal }),
  suggest: (
    api: ApiClient,
    patientId: number,
    test: { name: string; reason: string; urgency: Urgency; prep: string | null },
  ) =>
    api.post<{ items: DoctorTest[] }>(`/doctor/patients/${patientId}/tests`, {
      tests: [{ ...test, due_date: null, diagnosis_id: null }],
    }),
  cancelTest: (api: ApiClient, patientId: number, id: number) =>
    api.post<DoctorTest>(`/doctor/patients/${patientId}/tests/${id}/cancel`),
};

/** Plain lines to the document shape the server stores: one paragraph per line, no other formatting. */
export function notesDoc(text: string) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length === 0
    ? null
    : {
        type: "doc" as const,
        content: lines.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })),
      };
}
