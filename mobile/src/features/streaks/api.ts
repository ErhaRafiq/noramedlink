import type { ApiClient } from "@/lib/api/client";
import type { Award, DoctorStreaks, PatientStreaks } from "./types";

export const streaksApi = {
  patient: (api: ApiClient, signal?: AbortSignal) => api.get<PatientStreaks>("/patient/gamification", { signal }),
  checkIn: (api: ApiClient, id: number) => api.post<Award>(`/patient/appointments/${id}/check-in`),
  doctor: (api: ApiClient, signal?: AbortSignal) => api.get<DoctorStreaks>("/doctor/gamification", { signal }),
  start: (api: ApiClient, id: number) => api.post<Award>(`/doctor/appointments/${id}/start-visit`),
  complete: (api: ApiClient, id: number) => api.post<Award>(`/doctor/appointments/${id}/complete-visit`),
  leaderboard: (api: ApiClient, show: boolean) =>
    api.put<{ show: boolean }>("/doctor/gamification/leaderboard", { show }),
};
