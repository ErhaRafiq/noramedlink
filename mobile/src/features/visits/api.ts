import type { ApiClient } from "@/lib/api/client";
import type {
  Checklist,
  ClinicPage,
  HomeVisitCreate,
  LegacyRequest,
  Outcome,
  Page,
  PatientVisit,
  RequestCheck,
} from "./types";

export const PAGE_SIZE = 20;

export const visitsApi = {
  checklist: (api: ApiClient, signal?: AbortSignal) => api.get<Checklist>("/home-visits/checklist", { signal }),
  search: (api: ApiClient, body: RequestCheck) => api.post<Outcome>("/home-visits/doctors/search", body),
  create: (api: ApiClient, body: HomeVisitCreate) => api.post<Outcome>("/home-visits/requests", body),
  list: (api: ApiClient, offset: number, signal?: AbortSignal) =>
    api.get<Page<PatientVisit>>("/home-visits", { signal, query: { limit: PAGE_SIZE, offset } }),
  one: (api: ApiClient, id: number, signal?: AbortSignal) => api.get<PatientVisit>(`/home-visits/${id}`, { signal }),
  cancel: (api: ApiClient, id: number) => api.post<PatientVisit>(`/home-visits/${id}/cancel`, {}),
  legacy: (api: ApiClient, signal?: AbortSignal) => api.get<LegacyRequest[]>("/home-visits/legacy", { signal }),
  /** Real clinics near a place (public Google Maps listings, unverified, not on Nora). Read-only. */
  clinics: (
    api: ApiClient,
    place: { latitude: number; longitude: number },
    options: { specialty?: string; offset: number },
    signal?: AbortSignal,
  ) =>
    api.get<ClinicPage>("/home-visits/clinics", {
      signal,
      query: {
        latitude: place.latitude,
        longitude: place.longitude,
        limit: PAGE_SIZE,
        offset: options.offset,
        ...(options.specialty ? { specialty: options.specialty } : {}),
      },
    }),
};
