import { USER, fakeBackend, type Answer } from "@/test-utils";
import type {
  BodyMeasurement,
  HealthEntry,
  MedicationSchedule,
  MedicineReminder,
  PatientVitals,
  Profile,
} from "./types";

/** A small in-memory stand-in for the patient endpoints, so a screen can be used the way a person uses it. */
export type PatientData = {
  profile: Profile;
  record: HealthEntry[];
  options: { allergies: string[]; conditions: string[] };
  body: BodyMeasurement[];
  bodySummary: {
    weight: { value: number; measured_on: string; added_by_role: "patient" | "doctor" } | null;
    height: { value: number; measured_on: string; added_by_role: "patient" | "doctor" } | null;
    bmi: number | null;
    bmi_note: string | null;
  };
  vitals: PatientVitals[];
  medications: MedicationSchedule[];
  reminders: MedicineReminder[];
  /** Paths that should answer with a server error. */
  failing: string[];
};

export function aProfile(
  over: Partial<Profile["patient"] & object> = {},
  account: Partial<Profile["account"]> = {},
): Profile {
  return {
    account: {
      id: 7,
      full_name: "Test Person",
      email: "test@example.com",
      phone: "0300 1234567",
      role: "patient",
      created_at: "2026-01-01T00:00:00Z",
      email_verified: true,
      email_reminders: true,
      ...account,
    },
    patient: {
      date_of_birth: "1990-05-20",
      age: 36,
      gender: "female",
      cnic_masked: "*****-*****67-1",
      city: "Islamabad",
      address: null,
      blood_group: "B+",
      emergency_contact_name: "Sara",
      emergency_contact_phone: "0300 7654321",
      latest_weight_kg: null,
      latest_weight_date: null,
      latest_height_cm: null,
      latest_height_date: null,
      pregnancy: { status: "not_recorded", set_on: null, set_by_role: null, expired: false, max_months: 10 },
      ...over,
    },
    activity: { reports: 0, appointments: 0, prescriptions: 0, payments: 0 },
  };
}

export function entry(over: Partial<HealthEntry> = {}): HealthEntry {
  return {
    id: 1,
    kind: "allergy",
    name: "penicillin",
    note: null,
    severity: over.kind && over.kind !== "allergy" ? null : "severe",
    since: null,
    status: "active",
    added_by_role: "patient",
    added_by_name: null,
    recognised: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...over,
  };
}

export function emptyData(): PatientData {
  return {
    profile: aProfile(),
    record: [],
    options: { allergies: ["penicillin", "peanut", "pollen"], conditions: ["diabetes", "asthma"] },
    body: [],
    bodySummary: { weight: null, height: null, bmi: null, bmi_note: "BMI needs a weight and a height." },
    vitals: [],
    medications: [],
    reminders: [],
    failing: [],
  };
}

export type ExtraRoutes = (method: string, path: string, body: unknown, query: URLSearchParams) => Answer | null;

/** `extra` answers first (other features add their own routes); anything it returns null for falls through. */
export function patientBackend(data: PatientData, extra?: ExtraRoutes) {
  let nextId = 1000;
  const backend = fakeBackend((method, path, body, query): Answer => {
    const more = extra?.(method, path, body, query);
    if (more) return more;
    if (data.failing.includes(path)) return { status: 500, body: { detail: "boom" } };
    const ok = (b: unknown, status = 200): Answer => ({ status, body: b });
    const b = (body ?? {}) as Record<string, unknown>;

    if (path === "/auth/me") return ok({ ...USER });
    if (path === "/notifications/unread-count") return ok({ unread: 0 }); // the bell, on screens that show it
    if (path === "/profile" && method === "GET") return ok(data.profile);
    if (path === "/profile/account") {
      data.profile.account = {
        ...data.profile.account,
        full_name: String(b.full_name),
        phone: String(b.phone),
        email_reminders: Boolean(b.email_reminders),
      };
      return ok(data.profile);
    }
    if (path === "/patient/profile" && method === "PUT") {
      data.profile.patient = { ...data.profile.patient!, ...(b as object) } as Profile["patient"];
      return ok(data.profile);
    }
    if (path === "/patient/pregnancy-status") {
      data.profile.patient!.pregnancy = {
        status: b.status as never,
        set_on: "2026-12-01",
        set_by_role: "patient",
        expired: false,
        max_months: 10,
      };
      return ok(data.profile.patient!.pregnancy);
    }
    if (path === "/health-record/options") return ok(data.options);
    if (path === "/patient/health-record" && method === "GET") return ok(data.record);
    if (path === "/patient/health-record" && method === "POST") {
      const created = entry({
        id: nextId++,
        kind: b.kind as never,
        name: String(b.name),
        note: (b.note as string) ?? null,
        severity: (b.severity as never) ?? null,
        since: (b.since as string) ?? null,
      });
      data.record.push(created);
      return ok(created, 201);
    }
    const recordItem = /^\/patient\/health-record\/(\d+)$/.exec(path);
    if (recordItem) {
      const index = data.record.findIndex((e) => e.id === Number(recordItem[1]));
      if (method === "PATCH") data.record[index] = { ...data.record[index], ...(b as object) } as HealthEntry;
      if (method === "DELETE") data.record.splice(index, 1);
      return ok(method === "DELETE" ? { message: "Removed." } : data.record[index]);
    }
    if (path === "/patient/body-measurements/summary") return ok(data.bodySummary);
    if (path === "/patient/body-measurements" && method === "GET")
      return ok({ items: data.body, total: data.body.length, limit: 50, offset: 0 });
    if (path === "/patient/body-measurements" && method === "POST") {
      const kg =
        b.weight === undefined
          ? null
          : b.weight_unit === "lb"
            ? Math.round(Number(b.weight) * 0.45359237 * 100) / 100
            : Number(b.weight);
      const created: BodyMeasurement = {
        id: nextId++,
        weight_kg: kg,
        height_cm: (b.height_cm as number) ?? null,
        measured_on: (b.measured_on as string) ?? "2026-12-02",
        added_by_role: "patient",
        added_by_name: null,
        created_at: "2026-12-02T00:00:00Z",
      };
      data.body.unshift(created);
      return ok(created, 201);
    }
    const bodyItem = /^\/patient\/body-measurements\/(\d+)$/.exec(path);
    if (bodyItem && method === "DELETE") {
      data.body = data.body.filter((m) => m.id !== Number(bodyItem[1]));
      return ok({ message: "Reading removed." });
    }
    if (path === "/patient/vitals/basic" && method === "GET") return ok(data.vitals);
    if (path === "/patient/vitals/basic" && method === "POST") {
      const created: PatientVitals = {
        id: nextId++,
        user_id: 7,
        blood_pressure: String(b.blood_pressure),
        sugar_level: String(b.sugar_level),
        created_at: "2026-12-02T08:00:00Z",
      };
      data.vitals.unshift(created);
      return ok(created, 201);
    }
    if (path === "/patient/medications" && method === "GET") return ok(data.medications);
    if (path === "/patient/medications" && method === "POST") {
      const created: MedicationSchedule = {
        id: nextId++,
        patient_id: 7,
        medicine_name: String(b.medicineName),
        dosage: String(b.dosage),
        instructions: (b.instructions as string) ?? null,
        start_date: String(b.startDate),
        end_date: (b.endDate as string) ?? null,
        status: "ACTIVE",
        created_at: "2026-12-02T00:00:00Z",
      };
      data.medications.push(created);
      return ok(created, 201);
    }
    if (path === "/patient/medicine-reminders/today") return ok(data.reminders);
    if (path === "/patient/medicine-reminders" && method === "POST") {
      const medication = data.medications.find((m) => m.id === Number(b.medicationId));
      const created: MedicineReminder = {
        id: nextId++,
        medication_id: Number(b.medicationId),
        patient_id: 7,
        reminder_time: String(b.reminderTime),
        frequency: String(b.frequency),
        status: "UPCOMING",
        taken_at: null,
        skipped_at: null,
        created_at: "",
        updated_at: "",
        medication,
      };
      data.reminders.push(created);
      return ok(created, 201);
    }
    const action = /^\/patient\/medicine-reminders\/(\d+)\/(mark-taken|skip)$/.exec(path);
    if (action) {
      const reminder = data.reminders.find((r) => r.id === Number(action[1]))!;
      reminder.status = action[2] === "mark-taken" ? "TAKEN" : "SKIPPED";
      return ok(reminder);
    }
    return { status: 404, body: { detail: `no route ${method} ${path}` } };
  });
  return backend;
}
