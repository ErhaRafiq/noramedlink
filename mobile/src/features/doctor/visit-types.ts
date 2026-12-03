/** Doctor side of home visits (backend/services/home_visits/schemas.py). */
import type { Page } from "./types";

export type VisitSummary = { findings: string; advice: string; follow_up: string };

export type DoctorOffer = {
  id: number;
  reason: string;
  specialty: string;
  distance: string;
  expires_at: string;
  created_at: string;
};

export type DoctorVisit = {
  id: number;
  status: string;
  status_label: string;
  reason: string;
  specialty: string;
  patient: {
    name: string;
    phone: string | null;
    address_text: string | null;
    latitude: number | null;
    longitude: number | null;
    location: string | null;
  };
  distance: string;
  eta: { minutes: number; label: string } | null;
  summary: VisitSummary | null;
  created_at: string;
  accepted_at: string | null;
  en_route_at: string | null;
  arrived_at: string | null;
  completed_at: string | null;
  closed_at: string | null;
  ended_at: string | null;
};

export type VisitSettings = {
  enabled: boolean;
  radius_km: number | null;
  latitude: number | null;
  longitude: number | null;
  home_visit_fee: number | null;
  note: string;
};

export type SettingsInput = {
  enabled: boolean;
  radius_km?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  home_visit_fee?: number | null;
};

export type CancelReason = "unwell" | "urgent_elsewhere" | "too_far" | "patient_unreachable" | "other";
export type VisitRef = { id: number; status: string; message: string };
export type { Page };
