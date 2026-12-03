import type { ExtraRoutes } from "@/features/health/test-backend";
import type { Answer } from "@/test-utils";
import type {
  Availability,
  DoctorOverview,
  HealthEntry,
  MedicationCheck,
  OverviewAppointment,
  Prescription,
  SafetyAlert,
} from "./types";
import type { DoctorOffer, DoctorVisit, VisitSettings } from "./visit-types";

const HOUR = 3600_000;

export function anOverviewAppointment(over: Partial<OverviewAppointment> = {}): OverviewAppointment {
  return {
    id: 100,
    userId: 7,
    date: new Date(Date.now() + 24 * HOUR).toISOString(),
    durationMinutes: 30,
    mode: "in_clinic",
    meetingUrl: null,
    status: "BOOKED",
    paymentStatus: "PENDING",
    patientName: "Sara Ahmed",
    patientEmail: "sara@example.com",
    hasDashboardAccess: false,
    accessExpiresAt: null,
    ...over,
  };
}

export function anAlert(over: Partial<SafetyAlert> = {}): SafetyAlert {
  return {
    id: "interaction:warfarin+ibuprofen",
    kind: "interaction",
    severity: "major",
    level: "HIGH_RISK",
    requires_justification: true,
    medicine: "Ibuprofen",
    title: "Ibuprofen with warfarin",
    effect: "Raises the risk of bleeding.",
    management: "Avoid, or monitor closely.",
    evidence: ["Warfarin is on the patient's list"],
    sources: [{ label: "Demo knowledge base" }],
    ...over,
  };
}

export function aCheck(over: Partial<MedicationCheck> = {}, alerts: SafetyAlert[] = []): MedicationCheck {
  return {
    context: {
      medicines: [{ name: "Warfarin" }],
      conditions: [],
      allergies: [],
      allergy_status: "not_recorded",
      labs: [],
      pregnancy: "not_recorded",
      age: 40,
      weight: null,
    },
    items: [
      {
        medicine: "Ibuprofen",
        resolved: { name: "Ibuprofen", known: true, high_alert: false },
        dose: null,
        frequency: null,
        duration: null,
        alerts,
        worst: alerts[0]?.severity ?? null,
        alternatives: [],
      },
    ],
    worst: alerts[0]?.severity ?? null,
    requires_justification: alerts.filter((a) => a.requires_justification),
    note: "Advisory decision support. No data does not mean safe.",
    ...over,
  };
}

export function aPrescription(over: Partial<Prescription> = {}): Prescription {
  return {
    id: 300,
    patient_id: 7,
    doctor_name: "Dr. Ayesha Khan",
    status: "confirmed",
    notes: null,
    created_at: "2026-11-20T10:00:00Z",
    cancelled_at: null,
    items: [
      { medicine: "Paracetamol", generic: "paracetamol", dose: "500 mg", frequency: "twice a day", duration: "3 days" },
    ],
    overrides: [],
    ...over,
  };
}

export function aVisitOffer(over: Partial<DoctorOffer> = {}): DoctorOffer {
  return {
    id: 61,
    reason: "Fever and body ache",
    specialty: "General Physician",
    distance: "straight-line distance, about 3 km",
    expires_at: new Date(Date.now() + 4 * 60_000).toISOString(),
    created_at: new Date().toISOString(),
    ...over,
  };
}

export function aDoctorVisit(over: Partial<DoctorVisit> = {}): DoctorVisit {
  return {
    id: 62,
    status: "accepted",
    status_label: "Doctor accepted",
    reason: "Fever and body ache",
    specialty: "General Physician",
    patient: {
      name: "Sara Ahmed",
      phone: "0300 1234567",
      address_text: "House 4, Street 9, F-7",
      latitude: 33.69,
      longitude: 73.06,
      location: "accurate to about 40 m",
    },
    distance: "about 3 km",
    eta: null,
    summary: null,
    created_at: new Date().toISOString(),
    accepted_at: new Date().toISOString(),
    en_route_at: null,
    arrived_at: null,
    completed_at: null,
    closed_at: null,
    ended_at: null,
    ...over,
  };
}

export type DoctorData = {
  overview: DoctorOverview;
  record: HealthEntry[];
  prescriptions: Prescription[];
  check: MedicationCheck | ((items: { medicine: string }[]) => MedicationCheck);
  medicines: { name: string; generic: string; brand: string | null; classes: string[]; match: number }[];
  offers: DoctorOffer[];
  visits: DoctorVisit[];
  settings: VisitSettings;
  availability: Availability;
  /** Patients whose access has ended: their record endpoints answer 403. */
  closed: number[];
  unlockAnswer: Answer | null;
  failing: string[];
  limited: string[];
};

export function emptyDoctor(): DoctorData {
  return {
    overview: {
      doctor: { id: 5, name: "Dr. Ayesha Khan", email: "doc@example.com", role: "DOCTOR" },
      stats: { appointments: 0, patients: 0, emergencyBookings: 0, medicalRecords: 0, medications: 0 },
      appointments: [],
      patients: [],
      medicalRecords: [],
      medications: [],
    },
    record: [],
    prescriptions: [],
    check: aCheck(),
    medicines: [{ name: "Ibuprofen", generic: "ibuprofen", brand: null, classes: ["nsaid"], match: 100 }],
    offers: [],
    visits: [],
    settings: {
      enabled: false,
      radius_km: null,
      latitude: null,
      longitude: null,
      home_visit_fee: null,
      note: "Straight-line distance only.",
    },
    availability: { timezone: "Asia/Karachi", slot_choices: [15, 30, 60], windows: [] },
    closed: [],
    unlockAnswer: null,
    failing: [],
    limited: [],
  };
}

/** The fake doctor endpoints, and the patient's code and prescriptions. Records what was sent. */
export function doctorRoutes(data: DoctorData) {
  const sent = {
    status: [] as { id: number; body: Record<string, unknown> }[],
    unlock: [] as string[],
    ended: [] as number[],
    checks: [] as unknown[],
    prescribed: [] as Record<string, unknown>[],
    cancelledRx: [] as number[],
    steps: [] as string[],
    settings: [] as Record<string, unknown>[],
    hours: [] as unknown[],
  };

  const extra: ExtraRoutes = (method, path, body) => {
    const mine =
      path.startsWith("/doctor") ||
      path.startsWith("/home-visits") ||
      path.startsWith("/patient/dashboard-otp") ||
      path.startsWith("/patient/prescriptions") ||
      /^\/appointments\/\d+$/.test(path);
    if (!mine) return null;
    if (data.failing.includes(path)) return { status: 500, body: { detail: "boom" } };
    if (data.limited.includes(path))
      return { status: 429, body: { detail: "Too many requests. Try again in 30 seconds." } };
    const ok = (b: unknown, status = 200): Answer => ({ status, body: b });
    const b = (body ?? {}) as Record<string, any>;

    if (path === "/doctor/overview") return ok(data.overview);
    if (path === "/doctor/access/unlock") {
      sent.unlock.push(String(b.patientAccessOtp));
      return (
        data.unlockAnswer ??
        ok({
          message: "Unlocked",
          patient: { id: 7, name: "Sara Ahmed", email: "sara@example.com" },
          expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
        })
      );
    }
    if (path === "/doctor/access/end") {
      sent.ended.push(Number(b.patientId));
      return ok({ message: "Consultation session ended." });
    }

    const appointment = /^\/appointments\/(\d+)$/.exec(path);
    if (appointment && method === "PUT") {
      sent.status.push({ id: Number(appointment[1]), body: b });
      return ok({ id: Number(appointment[1]), ...b });
    }

    const patient = /^\/doctor\/patients\/(\d+)\/(.+)$/.exec(path);
    if (patient) {
      const id = Number(patient[1]);
      if (data.closed.includes(id)) return { status: 403, body: { detail: "No active access to this patient." } };
      const area = patient[2];
      if (area === "health-record") return ok(data.record);
      if (area === "body-measurements/summary")
        return ok({
          weight: { value: 61, measured_on: "2026-11-01", added_by_role: "patient" },
          height: { value: 165, measured_on: "2026-11-01", added_by_role: "patient" },
          bmi: 22.4,
          bmi_note: null,
          bmi_category: "Normal",
          bmi_category_note: null,
          weight_current: true,
          weight_max_age_days: 90,
          disclaimer: "Advisory only.",
        });
      if (area === "medication-check") {
        sent.checks.push(b.items);
        return ok(typeof data.check === "function" ? data.check(b.items) : data.check);
      }
      if (area === "prescriptions" && method === "POST") {
        sent.prescribed.push(b);
        const made = aPrescription({ id: 400 + sent.prescribed.length });
        data.prescriptions = [made, ...data.prescriptions];
        return ok(made, 201);
      }
      if (area === "prescriptions")
        return ok({ items: data.prescriptions, total: data.prescriptions.length, limit: 20, offset: 0 });
      const cancel = /^prescriptions\/(\d+)\/cancel$/.exec(area);
      if (cancel) {
        sent.cancelledRx.push(Number(cancel[1]));
        data.prescriptions = data.prescriptions.map((p) =>
          p.id === Number(cancel[1]) ? { ...p, status: "cancelled" as const } : p,
        );
        return ok(data.prescriptions.find((p) => p.id === Number(cancel[1])));
      }
    }
    if (path === "/doctor/medicines/search") return ok(data.medicines);
    if (path === "/doctor/availability" && method === "GET") return ok(data.availability);
    if (path === "/doctor/availability" && method === "PUT") {
      sent.hours.push(b.windows);
      data.availability = { ...data.availability, windows: b.windows };
      return ok(data.availability);
    }

    if (path === "/home-visits/doctor/offers") return ok(data.offers);
    if (path === "/home-visits/doctor/visits")
      return ok({ items: data.visits, total: data.visits.length, limit: 20, offset: 0 });
    if (path === "/home-visits/doctor/settings" && method === "GET") return ok(data.settings);
    if (path === "/home-visits/doctor/settings" && method === "PUT") {
      sent.settings.push(b);
      data.settings = { ...data.settings, ...b } as VisitSettings;
      return ok(data.settings);
    }
    const step = /^\/home-visits\/(\d+)\/(accept|decline|en-route|arrived|complete|close|doctor-cancel|escalate)$/.exec(
      path,
    );
    if (step && method === "POST") {
      sent.steps.push(`${step[2]}:${step[1]}:${JSON.stringify(b)}`);
      return ok({ id: Number(step[1]), status: step[2], message: "" });
    }

    if (path === "/patient/dashboard-otp")
      return ok({
        message: "ok",
        otp: { code: "K7M2QX", expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() },
      });
    if (path === "/patient/prescriptions")
      return ok({
        items: data.prescriptions.map((p) => ({
          id: p.id,
          doctor_name: p.doctor_name,
          status: p.status,
          created_at: p.created_at,
          items: p.items.map((i) => ({
            medicine: i.medicine,
            generic: i.generic,
            how_to_take: [i.dose, i.frequency].filter(Boolean).join(", "),
            duration: i.duration ?? null,
            instructions: null,
          })),
        })),
        total: data.prescriptions.length,
      });
    return null;
  };
  return { extra, sent };
}
