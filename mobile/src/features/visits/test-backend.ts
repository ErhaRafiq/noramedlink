import type { ExtraRoutes } from "@/features/health/test-backend";
import { aDoctor } from "@/features/care/test-backend";
import type { Answer } from "@/test-utils";
import type { SymptomCheck } from "@/features/symptoms/types";
import type { Checklist, DoctorChoice, LegacyRequest, PatientVisit } from "./types";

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
  symptom: SymptomCheck | ((text: string) => SymptomCheck);
  failing: string[];
  limited: string[];
};

export function emptyVisits(): VisitData {
  return {
    visits: [],
    legacy: [],
    choices: [aChoice()],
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

  const extra: ExtraRoutes = (method, path, body) => {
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
  return { extra, created, searched, cancelled, doctor: aDoctor };
}
