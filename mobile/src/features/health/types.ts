/** Shapes of the patient endpoints (backend/schemas.py). The website's lib/types.ts has the same ones. */

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export type HealthKind = "allergy" | "chronic_condition" | "diagnosis" | "family_history";

export type HealthEntry = {
  id: number;
  kind: HealthKind;
  name: string;
  note: string | null;
  /** Allergies only. */
  severity: "mild" | "moderate" | "severe" | null;
  since: string | null;
  status: "active" | "resolved";
  added_by_role: "patient" | "doctor";
  added_by_name: string | null;
  /** False: saved, but the medication check does not know this word and cannot use it. */
  recognised: boolean;
  created_at: string;
  updated_at: string;
};

export type HealthEntryInput = {
  kind: HealthKind;
  name: string;
  note?: string;
  severity?: "mild" | "moderate" | "severe";
  since?: string;
};

export type HealthEntryChanges = Partial<Pick<HealthEntryInput, "name" | "note" | "severity" | "since">> & {
  status?: "active" | "resolved";
};

export type HealthOptions = { allergies: string[]; conditions: string[] };

export type BodyMeasurement = {
  id: number;
  weight_kg: number | null;
  height_cm: number | null;
  measured_on: string;
  added_by_role: "patient" | "doctor";
  added_by_name: string | null;
  created_at: string;
};

export type BodyLatest = { value: number; measured_on: string; added_by_role: "patient" | "doctor" };

export type BodySummary = {
  weight: BodyLatest | null;
  height: BodyLatest | null;
  bmi: number | null;
  bmi_note: string | null;
};

export type BodyMeasurementInput = {
  weight?: number;
  weight_unit?: "kg" | "lb";
  height_cm?: number;
  measured_on?: string;
};

export type PregnancyStatus = "pregnant" | "not_pregnant" | "not_recorded";

export type PregnancyState = {
  status: PregnancyStatus;
  set_on: string | null;
  set_by_role: string | null;
  expired: boolean;
  max_months: number;
};

export type PatientVitals = {
  id: number;
  user_id: number;
  blood_pressure: string;
  sugar_level: string;
  created_at: string;
};

export type MedicationSchedule = {
  id: number;
  patient_id: number;
  medicine_name: string;
  dosage: string;
  instructions: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  created_at: string;
};

export type MedicineReminder = {
  id: number;
  medication_id: number;
  patient_id: number;
  reminder_time: string;
  frequency: string;
  status: "UPCOMING" | "DUE_NOW" | "TAKEN" | "MISSED" | "SKIPPED" | string;
  taken_at: string | null;
  skipped_at: string | null;
  created_at: string;
  updated_at: string;
  medication?: MedicationSchedule;
};

export type PatientProfile = {
  date_of_birth: string;
  age: number;
  gender: string;
  cnic_masked: string;
  city: string | null;
  address: string | null;
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  latest_weight_kg: number | null;
  latest_weight_date: string | null;
  latest_height_cm: number | null;
  latest_height_date: string | null;
  pregnancy: PregnancyState | null;
};

export type Profile = {
  account: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    role: string;
    created_at: string;
    email_verified: boolean;
    email_reminders: boolean;
  };
  patient: PatientProfile | null;
  activity: { reports: number; appointments: number; prescriptions: number; payments: number };
};

export type PatientProfileInput = {
  date_of_birth: string;
  gender: string;
  city: string | null;
  address: string | null;
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
};

export type PatientPrescription = {
  id: number;
  doctor_name: string;
  status: "confirmed" | "cancelled";
  created_at: string;
  items: {
    medicine: string;
    generic: string | null;
    how_to_take: string;
    duration: string | null;
    instructions: string | null;
  }[];
};
