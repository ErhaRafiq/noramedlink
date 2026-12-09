/** Shapes of the home-visit endpoints (backend/services/home_visits/schemas.py). */

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export type Place = { latitude: number; longitude: number; accuracy_m: number | null; source: "device" | "manual" };

export type ChecklistQuestion = { id: string; question: string };
export type Checklist = { notice: string; questions: ChecklistQuestion[] };

export type DoctorGender = "female" | "male";

export type RequestCheck = {
  reason: string;
  checklist: Record<string, boolean>;
  location: Place;
  doctor_gender?: DoctorGender;
};

export type HomeVisitCreate = RequestCheck & {
  mode: "auto" | "choose";
  doctor_id?: number;
  phone: string;
  address_text: string;
};

export type DoctorChoice = {
  doctor_id: number;
  name: string;
  specialty: string;
  hospital: string | null;
  distance: string;
  availability: "now" | "soon";
  consultation_fee: number | null;
  home_visit_fee: number | null;
  gender: DoctorGender | null;
  pmdc_verified: boolean;
  is_demo: boolean;
};

export type VisitSummary = { findings: string; advice: string; follow_up: string };

export type PatientVisit = {
  id: number;
  status: string;
  status_label: string;
  mode: string;
  reason: string;
  specialty: string;
  address_text: string;
  location: string;
  doctor: { id: number; name: string; specialty: string; hospital: string | null } | null;
  offered_to_count: number;
  offer_expires_at: string | null;
  eta: { minutes: number; label: string } | null;
  summary: VisitSummary | null;
  emergency_notice: string | null;
  created_at: string;
  accepted_at: string | null;
  en_route_at: string | null;
  arrived_at: string | null;
  completed_at: string | null;
  closed_at: string | null;
  ended_at: string | null;
};

export type Outcome = {
  outcome: "emergency" | "not_suitable" | "created" | "doctors";
  message: string;
  red_flags: string[];
  visit: PatientVisit | null;
  doctors: DoctorChoice[];
  specialty: string | null;
};

export type LegacyRequest = { id: number; created_at: string; symptoms: string; address: string; note: string };

/**
 * A real clinic or doctor from the "near you" list: a public Google Maps listing that Nora has not checked, with no
 * account here. It has no PMDC, verified, fee or request field on purpose: it can never be sent a request.
 */
export type ClinicListing = {
  id: number;
  name: string;
  category: string | null;
  specialty: string;
  specialty_label: string;
  address: string | null;
  /** null: the listing has no phone number. */
  phone: string | null;
  /** Google's rating, not Nora's. */
  google_rating: number | null;
  google_review_count: number;
  latitude: number;
  longitude: number;
  distance_km: number;
  distance: string;
};

export type ClinicSpecialty = { key: string; label: string; count: number };

export type ClinicPage = Page<ClinicListing> & {
  specialties: ClinicSpecialty[];
  source: string;
  collected_on: string | null;
  notice: string;
};
