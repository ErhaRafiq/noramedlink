import type { ApiClient } from "@/lib/api/client";
import type {
  CancelReason,
  DoctorOffer,
  DoctorVisit,
  Page,
  SettingsInput,
  VisitRef,
  VisitSettings,
} from "./visit-types";

export const visitApi = {
  offers: (api: ApiClient, signal?: AbortSignal) => api.get<DoctorOffer[]>("/home-visits/doctor/offers", { signal }),
  visits: (api: ApiClient, signal?: AbortSignal) =>
    api.get<Page<DoctorVisit>>("/home-visits/doctor/visits", { signal, query: { limit: 20, offset: 0 } }),
  accept: (api: ApiClient, id: number) => api.post<DoctorVisit>(`/home-visits/${id}/accept`, {}),
  decline: (api: ApiClient, id: number) => api.post<VisitRef>(`/home-visits/${id}/decline`, {}),
  enRoute: (api: ApiClient, id: number, eta_minutes?: number) =>
    api.post<DoctorVisit>(`/home-visits/${id}/en-route`, eta_minutes ? { eta_minutes } : {}),
  arrived: (api: ApiClient, id: number) => api.post<DoctorVisit>(`/home-visits/${id}/arrived`, {}),
  complete: (api: ApiClient, id: number) => api.post<DoctorVisit>(`/home-visits/${id}/complete`, {}),
  close: (api: ApiClient, id: number, body: { findings: string; advice: string; follow_up: string }) =>
    api.post<DoctorVisit>(`/home-visits/${id}/close`, body),
  cancel: (api: ApiClient, id: number, reason: CancelReason) =>
    api.post<VisitRef>(`/home-visits/${id}/doctor-cancel`, { reason }),
  escalate: (api: ApiClient, id: number) => api.post<VisitRef>(`/home-visits/${id}/escalate`, {}),
  settings: (api: ApiClient, signal?: AbortSignal) =>
    api.get<VisitSettings>("/home-visits/doctor/settings", { signal }),
  saveSettings: (api: ApiClient, body: SettingsInput) => api.put<VisitSettings>("/home-visits/doctor/settings", body),
};
