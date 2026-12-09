import type { BadgeTone } from "@/components/ui/Badge";
import type { PatientVisit } from "./types";

const TERMINAL = new Set(["closed", "cancelled", "declined", "no_doctor_found", "expired", "referred_emergency"]);

export function isLive(visit: Pick<PatientVisit, "status">): boolean {
  return !TERMINAL.has(visit.status);
}

/** Only these can be cancelled by the patient (the server also checks). */
export function canCancel(visit: Pick<PatientVisit, "status">): boolean {
  return ["offered", "accepted", "en_route"].includes(visit.status);
}

export function visitTone(status: string): BadgeTone {
  if (["accepted", "en_route", "arrived", "completed", "closed"].includes(status)) return "success";
  if (status === "offered") return "warning";
  if (status === "referred_emergency") return "danger";
  return "neutral";
}

/** The steps of a visit that went well, in order, with the time each was reached. */
export function progress(visit: PatientVisit): { key: string; label: string; at: string | null; done: boolean }[] {
  return [
    { key: "offered", label: "Request sent", at: visit.created_at },
    { key: "accepted", label: "Doctor accepted", at: visit.accepted_at },
    { key: "en_route", label: "Doctor on the way", at: visit.en_route_at },
    { key: "arrived", label: "Doctor arrived", at: visit.arrived_at },
    { key: "completed", label: "Visit finished", at: visit.completed_at },
    { key: "closed", label: "Saved to your record", at: visit.closed_at },
  ].map((step) => ({ ...step, done: step.at !== null }));
}

/** Plain meaning of an ending that is not a success. */
export const ENDING_TEXT: Record<string, string> = {
  no_doctor_found: "No doctor near you could take this request. Try again later, or book a clinic or online visit.",
  expired: "No doctor answered in time. You can send a new request, or book a clinic or online visit.",
  declined: "The doctor could not come. You can send a new request.",
  cancelled: "This request was cancelled.",
};

export function seconds(until: string | null, now = Date.now()): number {
  return until ? Math.max(0, Math.round((new Date(until).getTime() - now) / 1000)) : 0;
}

export function countdown(until: string | null, now = Date.now()): string {
  const total = seconds(until, now);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function validLatitude(v: string): boolean {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) && n >= -90 && n <= 90;
}
export function validLongitude(v: string): boolean {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) && n >= -180 && n <= 180;
}

/** Opens Google Maps at a listing's coordinates. A fixed address: nothing from the listing's own text is used. */
export function clinicMapsUrl(clinic: { latitude: number; longitude: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${clinic.latitude},${clinic.longitude}`;
}

/** "Google rating 4.6 (24 reviews)": Google's rating, labelled as such, or "No Google rating". */
export function googleRatingLabel(clinic: { google_rating: number | null; google_review_count: number }): string {
  if (clinic.google_rating === null) return "No Google rating";
  const n = clinic.google_review_count;
  return `Google rating ${clinic.google_rating.toFixed(1)} (${n.toLocaleString("en-PK")} ${n === 1 ? "review" : "reviews"})`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-12-06" -> "6 December 2026" (no locale data needed). */
export function collectedLabel(iso: string | null): string {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  return match ? `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}` : "";
}
