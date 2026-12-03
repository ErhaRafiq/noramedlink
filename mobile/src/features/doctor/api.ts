import type { ApiClient } from "@/lib/api/client";
import type { Appointment } from "@/features/care/types";
import type { BodySummary } from "@/features/health/types";
import type {
  Availability,
  AvailabilityWindow,
  DoctorOverview,
  HealthEntry,
  MedicationCheck,
  MedicineOption,
  Page,
  Prescription,
  PrescriptionItemInput,
  Unlocked,
} from "./types";

export const doctorApi = {
  overview: (api: ApiClient, signal?: AbortSignal) => api.get<DoctorOverview>("/doctor/overview", { signal }),
  unlock: (api: ApiClient, code: string) =>
    api.post<Unlocked>("/doctor/access/unlock", { patientAccessOtp: code.trim() }),
  endAccess: (api: ApiClient, patientId: number) => api.post<{ message: string }>("/doctor/access/end", { patientId }),

  setStatus: (api: ApiClient, id: number, status: "COMPLETED" | "NO_SHOW" | "CANCELLED") =>
    api.put<Appointment>(`/appointments/${id}`, { status }),
  setMeetingLink: (api: ApiClient, id: number, meeting_url: string) =>
    api.put<Appointment>(`/appointments/${id}`, { meeting_url }),

  healthRecord: (api: ApiClient, patientId: number, signal?: AbortSignal) =>
    api.get<HealthEntry[]>(`/doctor/patients/${patientId}/health-record`, { signal }),
  bodySummary: (api: ApiClient, patientId: number, signal?: AbortSignal) =>
    api.get<DoctorBodySummary>(`/doctor/patients/${patientId}/body-measurements/summary`, { signal }),

  searchMedicines: (api: ApiClient, q: string, signal?: AbortSignal) =>
    api.get<MedicineOption[]>("/doctor/medicines/search", { signal, query: { q } }),
  check: (api: ApiClient, patientId: number, items: PrescriptionItemInput[]) =>
    api.post<MedicationCheck>(`/doctor/patients/${patientId}/medication-check`, { items }, { timeoutMs: 30_000 }),
  prescribe: (
    api: ApiClient,
    patientId: number,
    body: {
      items: PrescriptionItemInput[];
      overrides: { alert_id: string; justification: string }[];
      notes?: string;
    },
  ) => api.post<Prescription>(`/doctor/patients/${patientId}/prescriptions`, body, { timeoutMs: 30_000 }),
  prescriptions: (api: ApiClient, patientId: number, signal?: AbortSignal) =>
    api.get<Page<Prescription>>(`/doctor/patients/${patientId}/prescriptions`, { signal, query: { limit: 20 } }),
  cancelPrescription: (api: ApiClient, patientId: number, id: number) =>
    api.post<Prescription>(`/doctor/patients/${patientId}/prescriptions/${id}/cancel`, {}),

  availability: (api: ApiClient, signal?: AbortSignal) => api.get<Availability>("/doctor/availability", { signal }),
  saveAvailability: (api: ApiClient, windows: AvailabilityWindow[]) =>
    api.put<Availability>("/doctor/availability", { windows }),
};

export type DoctorBodySummary = BodySummary & {
  bmi_category: string | null;
  bmi_category_note: string | null;
  weight_current: boolean | null;
  weight_max_age_days: number;
  disclaimer: string;
};
