/** Shapes of the doctor, appointment and payment endpoints (backend/schemas.py). */

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export type ConsultationMode = "in_clinic" | "online" | "home";

export type Doctor = {
  id: number;
  doctor_id: number | null;
  name: string;
  specialty: string;
  location: string;
  rating: number | null;
  rating_count: number;
  available_today: boolean;
  next_available: string | null;
  has_schedule: boolean;
  consultation_fee: number | null;
  qualifications: string | null;
  experience_years: number | null;
  bio: string | null;
  city: string | null;
  languages: string[];
  consultation_modes: ConsultationMode[] | string[];
  pmdc_verified: boolean;
  pmdc_checked_at: string | null;
  gender: "male" | "female" | null;
  home_visit_fee: number | null;
  is_demo: boolean;
};

export type DoctorSort = "soonest" | "rating" | "fee" | "experience" | "name";

export type DoctorFilters = {
  query: string;
  specialty: string;
  city: string;
  mode: ConsultationMode | "";
  availableToday: boolean;
  pmdcVerified: boolean;
  gender: "male" | "female" | "";
  maxFee: string;
  minRating: string;
  sort: DoctorSort;
};

export type Slot = { start: string; end: string; available: boolean };
export type DaySlots = { day: string; slots: Slot[] };
export type Slots = { timezone: string; days: DaySlots[] };

export type Review = { rating: number; comment: string | null; created_at: string };

export type Appointment = {
  id: number;
  user_id: number;
  doctor_id: number | null;
  doctor_name: string;
  date: string;
  duration_minutes: number;
  mode: ConsultationMode | string;
  status: "BOOKED" | "COMPLETED" | "NO_SHOW" | "CANCELLED" | string;
  payment_status: "PENDING" | "PAID" | string;
  notes: string | null;
  specialty: string | null;
  reason: string | null;
  /** Online visits: the link, only from 15 minutes before the start until the end. */
  meeting_url: string | null;
  has_meeting_link: boolean;
  consultation_fee: number | null;
  reviewed: boolean;
  created_at: string;
  updated_at: string;
};

export type BookingResponse = { message: string; appointment: Appointment; dashboard_access_granted: boolean };

export type Payment = {
  id: number;
  user_id: number;
  appointment_id: number | null;
  amount: number;
  currency: string;
  method: string;
  purpose: string;
  status: "PENDING" | "PAID" | "FAILED" | "EXPIRED" | "REFUND_PENDING" | "REFUNDED" | "REFUND_FAILED" | string;
  reference: string;
  invoice_number: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Checkout = { payment: Payment; checkout_url: string };
