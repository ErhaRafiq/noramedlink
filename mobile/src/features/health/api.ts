import type { ApiClient } from "@/lib/api/client";
import type {
  BodyMeasurement,
  BodyMeasurementInput,
  BodySummary,
  HealthEntry,
  HealthEntryChanges,
  HealthEntryInput,
  HealthOptions,
  MedicationSchedule,
  MedicineReminder,
  Page,
  PatientPrescription,
  PatientProfileInput,
  PatientVitals,
  PregnancyState,
  PregnancyStatus,
  Profile,
} from "./types";

export type Message = { message: string };

export const healthApi = {
  profile: (api: ApiClient, signal?: AbortSignal) => api.get<Profile>("/profile", { signal }),
  updateAccount: (api: ApiClient, body: { full_name: string; phone: string; email_reminders?: boolean }) =>
    api.patch<Profile>("/profile/account", body),
  updatePatientProfile: (api: ApiClient, body: PatientProfileInput) => api.put<Profile>("/patient/profile", body),

  healthRecord: (api: ApiClient, signal?: AbortSignal) => api.get<HealthEntry[]>("/patient/health-record", { signal }),
  healthOptions: (api: ApiClient, signal?: AbortSignal) => api.get<HealthOptions>("/health-record/options", { signal }),
  addHealthEntry: (api: ApiClient, entry: HealthEntryInput) => api.post<HealthEntry>("/patient/health-record", entry),
  changeHealthEntry: (api: ApiClient, id: number, changes: HealthEntryChanges) =>
    api.patch<HealthEntry>(`/patient/health-record/${id}`, changes),
  removeHealthEntry: (api: ApiClient, id: number) => api.delete<Message>(`/patient/health-record/${id}`),

  bodySummary: (api: ApiClient, signal?: AbortSignal) =>
    api.get<BodySummary>("/patient/body-measurements/summary", { signal }),
  bodyHistory: (api: ApiClient, signal?: AbortSignal) =>
    api.get<Page<BodyMeasurement>>("/patient/body-measurements", { signal, query: { limit: 50 } }),
  addBodyMeasurement: (api: ApiClient, input: BodyMeasurementInput) =>
    api.post<BodyMeasurement>("/patient/body-measurements", input),
  removeBodyMeasurement: (api: ApiClient, id: number) => api.delete<Message>(`/patient/body-measurements/${id}`),
  setPregnancyStatus: (api: ApiClient, status: PregnancyStatus) =>
    api.put<PregnancyState>("/patient/pregnancy-status", { status }),

  vitals: (api: ApiClient, signal?: AbortSignal) => api.get<PatientVitals[]>("/patient/vitals/basic", { signal }),
  addVitals: (api: ApiClient, body: { blood_pressure: string; sugar_level: string }) =>
    api.post<PatientVitals>("/patient/vitals/basic", body),

  medications: (api: ApiClient, signal?: AbortSignal) =>
    api.get<MedicationSchedule[]>("/patient/medications", { signal }),
  addMedication: (
    api: ApiClient,
    body: {
      medicineName: string;
      dosage: string;
      instructions?: string | null;
      startDate: string;
      endDate?: string | null;
    },
  ) => api.post<MedicationSchedule>("/patient/medications", body),
  remindersToday: (api: ApiClient, signal?: AbortSignal) =>
    api.get<MedicineReminder[]>("/patient/medicine-reminders/today", { signal }),
  addReminder: (api: ApiClient, body: { medicationId: number; reminderTime: string; frequency: string }) =>
    api.post<MedicineReminder>("/patient/medicine-reminders", body),
  markTaken: (api: ApiClient, id: number) =>
    api.patch<MedicineReminder>(`/patient/medicine-reminders/${id}/mark-taken`),
  skipReminder: (api: ApiClient, id: number) => api.patch<MedicineReminder>(`/patient/medicine-reminders/${id}/skip`),

  /** A one-time code the patient gives a doctor to open their record for a short time. */
  shareCode: (api: ApiClient) =>
    api.post<{ message: string; otp: { code: string; expiresAt: string } }>("/patient/dashboard-otp", {}),
  prescriptions: (api: ApiClient, signal?: AbortSignal) =>
    api.get<{ items: PatientPrescription[]; total: number }>("/patient/prescriptions", {
      signal,
      query: { limit: 50 },
    }),
};
