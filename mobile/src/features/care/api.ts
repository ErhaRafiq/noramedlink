import type { ApiClient } from "@/lib/api/client";
import type {
  Appointment,
  BookingResponse,
  Checkout,
  Doctor,
  DoctorFilters,
  Page,
  Payment,
  Review,
  Slots,
} from "./types";

export const PAGE_SIZE = 20;

export const careApi = {
  doctors: (api: ApiClient, filters: DoctorFilters, signal?: AbortSignal) =>
    api.get<Doctor[]>("/appointments/doctors", {
      signal,
      query: {
        query: filters.query.trim(),
        specialty: filters.specialty,
        city: filters.city.trim(),
        mode: filters.mode,
        available_today: filters.availableToday ? "true" : undefined,
        max_fee: Number(filters.maxFee) > 0 ? Number(filters.maxFee) : undefined,
        min_rating: Number(filters.minRating) > 0 ? Number(filters.minRating) : undefined,
        sort: filters.sort,
        pmdc_verified: filters.pmdcVerified ? "true" : undefined,
        gender: filters.gender,
      },
    }),
  doctor: (api: ApiClient, id: number, signal?: AbortSignal) =>
    api.get<Doctor>(`/appointments/doctors/${id}`, { signal }),
  slots: (api: ApiClient, id: number, days = 14, signal?: AbortSignal) =>
    api.get<Slots>(`/appointments/doctors/${id}/slots`, { signal, query: { days } }),
  reviews: (api: ApiClient, id: number, signal?: AbortSignal) =>
    api.get<Review[]>(`/appointments/doctors/${id}/reviews`, { signal, query: { limit: 10 } }),

  appointments: (api: ApiClient, offset: number, signal?: AbortSignal) =>
    api.get<Page<Appointment>>("/appointments", { signal, query: { limit: PAGE_SIZE, offset } }),
  book: (
    api: ApiClient,
    body: { doctor_id: number; date: string; mode: string; reason?: string; patient_access_otp?: string },
  ) => api.post<BookingResponse>("/appointments", body),
  move: (api: ApiClient, id: number, date: string) => api.put<Appointment>(`/appointments/${id}`, { date }),
  cancel: (api: ApiClient, id: number) => api.put<Appointment>(`/appointments/${id}`, { status: "CANCELLED" }),
  review: (api: ApiClient, id: number, body: { rating: number; comment?: string }) =>
    api.post<Review>(`/appointments/${id}/review`, body),

  payments: (api: ApiClient, offset: number, signal?: AbortSignal) =>
    api.get<Page<Payment>>("/payments", { signal, query: { limit: PAGE_SIZE, offset } }),
  payment: (api: ApiClient, id: number, signal?: AbortSignal) => api.get<Payment>(`/payments/${id}`, { signal }),
  checkout: (api: ApiClient, appointmentId: number) =>
    api.post<Checkout>("/payments/checkout", { appointment_id: appointmentId }, { timeoutMs: 30_000 }),
};
