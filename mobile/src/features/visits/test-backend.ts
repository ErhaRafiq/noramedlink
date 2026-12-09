import type { ExtraRoutes } from "@/features/health/test-backend";
import { aDoctor } from "@/features/care/test-backend";
import type { Answer } from "@/test-utils";
import type { SymptomCheck } from "@/features/symptoms/types";
import type { Checklist, ClinicListing, DoctorChoice, LegacyRequest, PatientVisit } from "./types";

export function aVisit(over: Partial<PatientVisit> = {}): PatientVisit {
  return {
    id: 1,
    status: "offered",
    status_label: "Waiting for a doctor to accept",
    mode: "auto",
    reason: "Fever and body ache for two days",
    specialty: "General Physician",
    address_text: "House 4, Street 9, F-7, Islamabad",
    location: "accurate to about 40 m",
    doctor: null,
    offered_to_count: 3,
    offer_expires_at: new Date(Date.now() + 4 * 60_000).toISOString(),
    eta: null,
    summary: null,
    emergency_notice: null,
    created_at: new Date(Date.now() - 60_000).toISOString(),
    accepted_at: null,
    en_route_at: null,
    arrived_at: null,
    completed_at: null,
    closed_at: null,
    ended_at: null,
    ...over,
  };
}

export function aChoice(over: Partial<DoctorChoice> = {}): DoctorChoice {
  return {
    doctor_id: 21,
    name: "Dr. Sana Malik",
    specialty: "General Physician",
    hospital: "Capital Clinic",
    distance: "straight-line distance, about 3 km",
    availability: "now",
    consultation_fee: 2000,
    home_visit_fee: 3500,
    gender: "female",
    pmdc_verified: true,
    is_demo: true,
    ...over,
  };
}

export function aClinic(over: Partial<ClinicListing> = {}): ClinicListing {
  return {
    id: 1,
    name: "Aayan Health Clinic",
    category: "Medical clinic",
    specialty: "clinic",
    specialty_label: "Clinics and medical centres",
    address: "G-7 Markaz, Islamabad",
    phone: "+92 51 2606816",
    google_rating: 4.6,
    google_review_count: 24,
    latitude: 33.705375,
    longitude: 73.068264,
    distance_km: 1.2,
    distance: "straight-line distance, about 1.2 km",
    ...over,
  };
}

export const CLINIC_LABELS: Record<string, string> = {
  clinic: "Clinics and medical centres",
  dental: "Dental",
  skin: "Skin and hair",
};

export const CHECKLIST: Checklist = {
  notice: "Call 1122 or go to the nearest emergency department.",
  questions: [
    { id: "q1", question: "Is there chest pain or trouble breathing?" },
    { id: "q2", question: "Is the person unconscious or confused?" },
  ],
};

export type VisitData = {
  visits: PatientVisit[];
  legacy: LegacyRequest[];
  choices: DoctorChoice[];
  clinics: ClinicListing[];
  symptom: SymptomCheck | ((text: string) => SymptomCheck);
  failing: string[];
  limited: string[];
};

export function emptyVisits(): VisitData {
  return {
    visits: [],
    legacy: [],
    choices: [aChoice()],
    clinics: [
      aClinic({ id: 1, name: "Nearest Clinic", distance_km: 0.8, distance: "straight-line distance, about 0.8 km" }),
      aClinic({
        id: 2,
        name: "Dental Point",
        specialty: "dental",
        specialty_label: "Dental",
        phone: null,
        google_rating: null,
        google_review_count: 0,
        distance_km: 2.4,
        distance: "straight-line distance, about 2.4 km",
      }),
      aClinic({
        id: 3,
        name: "Skin Centre",
        specialty: "skin",
        specialty_label: "Skin and hair",
        phone: "+92 300 1112233",
        distance_km: 5.1,
        distance: "straight-line distance, about 5.1 km",
      }),
    ],
    symptom: {
      emergency: false,
      emergency_notice: null,
      warning_signs: [],
      suggestions: [],
      advisory: "Advisory only.",
    },
    failing: [],
    limited: [],
  };
}

/** The fake home-visit and symptom endpoints. The gate is simplified: "chest pain" or a "yes" is an emergency. */
export function visitRoutes(data: VisitData) {
  const created: Record<string, unknown>[] = [];
  const searched: Record<string, unknown>[] = [];
  const cancelled: number[] = [];
  const clinicQueries: URLSearchParams[] = [];

  const extra: ExtraRoutes = (method, path, body, query) => {
    if (!path.startsWith("/home-visits") && !path.startsWith("/symptoms")) return null;
    if (data.failing.includes(path)) return { status: 500, body: { detail: "boom" } } as Answer;
    if (data.limited.includes(path))
      return { status: 429, body: { detail: "Too many requests. Try again in 30 seconds." } };
    const ok = (b: unknown, status = 200): Answer => ({ status, body: b });
    const b = (body ?? {}) as Record<string, any>;

    if (path === "/symptoms/check")
      return ok(typeof data.symptom === "function" ? data.symptom(String(b.text)) : data.symptom);
    if (path === "/home-visits/checklist") return ok(CHECKLIST);
    if (path === "/home-visits/legacy") return ok(data.legacy);
    if (path === "/home-visits/clinics" && method === "GET") {
      clinicQueries.push(query);
      const group = query.get("specialty");
      const limit = Number(query.get("limit") ?? 20);
      const offset = Number(query.get("offset") ?? 0);
      const sorted = [...data.clinics].sort((x, y) => x.distance_km - y.distance_km);
      const chosen = sorted.filter((c) => !group || c.specialty === group);
      const counts = new Map<string, number>();
      for (const c of sorted) counts.set(c.specialty, (counts.get(c.specialty) ?? 0) + 1);
      return ok({
        items: chosen.slice(offset, offset + limit),
        total: chosen.length,
        limit,
        offset,
        specialties: [...counts].map(([key, count]) => ({ key, label: CLINIC_LABELS[key] ?? key, count })),
        source: "Google Maps listing (unverified)",
        collected_on: "2026-12-06",
        notice:
          "Real clinics and doctors near you (unverified, not on Nora, call them directly). These are public Google Maps listings.",
      });
    }

    const gate = (): Answer | null => {
      const yes = Object.values(b.checklist ?? {}).some((v) => v === true);
      if (/chest pain/i.test(String(b.reason)) || yes)
        return ok({
          outcome: "emergency",
          message: CHECKLIST.notice,
          red_flags: /chest pain/i.test(String(b.reason)) ? ["chest pain"] : [],
          visit: null,
          doctors: [],
          specialty: null,
        });
      if (Object.keys(b.checklist ?? {}).length < CHECKLIST.questions.length)
        return { status: 422, body: { detail: "Answer every safety question before sending the request." } };
      if (/broken bone/i.test(String(b.reason)))
        return ok({
          outcome: "not_suitable",
          message: "This kind of problem is better seen in a clinic. Book an appointment with a doctor instead.",
          red_flags: [],
          visit: null,
          doctors: [],
          specialty: "Orthopedic",
        });
      return null;
    };

    if (path === "/home-visits/doctors/search" && method === "POST") {
      searched.push(b);
      return (
        gate() ??
        ok({
          outcome: "doctors",
          message: "",
          red_flags: [],
          visit: null,
          doctors: data.choices,
          specialty: "General Physician",
        })
      );
    }
    if (path === "/home-visits/requests" && method === "POST") {
      created.push(b);
      const stop = gate();
      if (stop) return stop;
      const visit = aVisit({ id: 50 + created.length, reason: String(b.reason), address_text: String(b.address_text) });
      data.visits = [visit, ...data.visits];
      return ok(
        { outcome: "created", message: "", red_flags: [], visit, doctors: [], specialty: "General Physician" },
        201,
      );
    }
    if (path === "/home-visits" && method === "GET") {
      return ok({ items: data.visits, total: data.visits.length, limit: 20, offset: 0 });
    }
    const cancel = /^\/home-visits\/(\d+)\/cancel$/.exec(path);
    if (cancel && method === "POST") {
      cancelled.push(Number(cancel[1]));
      data.visits = data.visits.map((v) =>
        v.id === Number(cancel[1]) ? { ...v, status: "cancelled", status_label: "Cancelled" } : v,
      );
      return ok(data.visits.find((v) => v.id === Number(cancel[1])));
    }
    const one = /^\/home-visits\/(\d+)$/.exec(path);
    if (one) {
      const found = data.visits.find((v) => v.id === Number(one[1]));
      return found ? ok(found) : { status: 404, body: { detail: "Visit not found." } };
    }
    return null;
  };
  return { extra, created, searched, cancelled, clinicQueries, doctor: aDoctor };
}
