/** Shapes of the doctor endpoints. The overview keeps the website's camelCase (backend/routers/dashboard_access.py). */
import type { HealthEntry } from "@/features/health/types";

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export type OverviewAppointment = {
  id: number;
  userId: number;
  date: string;
  durationMinutes: number;
  mode: string;
  meetingUrl: string | null;
  status: string;
  paymentStatus: string;
  patientName: string;
  patientEmail: string;
  hasDashboardAccess: boolean;
  accessExpiresAt: string | null;
};

export type OverviewPatient = {
  id: number;
  name: string;
  email: string;
  latestVitals: { bloodPressure: string; sugarLevel: string; createdAt: string } | null;
  recordCount: number;
  appointmentCount: number;
  accessExpiresAt: string;
};

export type OverviewReport = {
  id: number;
  userId: number;
  title: string;
  fileName: string;
  scanStatus: string;
  validationStatus: string | null;
  createdAt: string;
  patientName: string;
};

export type OverviewMedication = {
  id: number;
  userId: number;
  name: string;
  dosage: string;
  status: string;
  createdAt: string;
  patientName: string;
};

export type DoctorOverview = {
  doctor: { id: number; name: string; email: string; role: string };
  stats: {
    appointments: number;
    patients: number;
    emergencyBookings: number;
    medicalRecords: number;
    medications: number;
  };
  appointments: OverviewAppointment[];
  patients: OverviewPatient[];
  medicalRecords: OverviewReport[];
  medications: OverviewMedication[];
};

export type Unlocked = { message: string; patient: { id: number; name: string; email: string }; expiresAt: string };

export type AvailabilityWindow = { weekday: number; start_time: string; end_time: string; slot_minutes: number };
export type Availability = { timezone: string; slot_choices: number[]; windows: AvailabilityWindow[] };

export type { HealthEntry };

// --- medication safety ---------------------------------------------------------------------------

export type MedicineOption = { name: string; generic: string; brand: string | null; classes: string[]; match: number };
export type SafetySeverity = "contraindicated" | "major" | "moderate" | "minor" | "info";

export type SafetyAlert = {
  id: string;
  kind: string;
  severity: SafetySeverity;
  level: "HIGH_RISK" | "CAUTION" | "INFO";
  requires_justification: boolean;
  medicine: string;
  title: string;
  effect: string;
  management: string;
  evidence: string[];
  sources: { label: string; reference?: string }[];
};

export type RankedAlternative = {
  rank: number;
  medicine: string;
  use: string;
  reason: string;
  alerts: SafetyAlert[];
  score: number;
};

export type CheckedItem = {
  medicine: string;
  resolved: { name: string; known: boolean; high_alert: boolean };
  dose: string | null;
  frequency: string | null;
  duration: string | null;
  alerts: SafetyAlert[];
  worst: SafetySeverity | null;
  alternatives: RankedAlternative[];
};

export type MedicationCheck = {
  context: {
    medicines: { name: string }[];
    conditions: { name: string }[];
    allergies: { name: string }[];
    allergy_status: "listed" | "none_recorded" | "not_recorded";
    labs: { test: string; value: number; unit: string; date: string | null }[];
    pregnancy: "pregnant" | "not_pregnant" | "not_recorded";
    age: number | null;
    weight: { value: number; date: string; entered_by: string; current: boolean; max_age_days: number } | null;
  };
  items: CheckedItem[];
  worst: SafetySeverity | null;
  requires_justification: SafetyAlert[];
  note: string;
};

export type PrescriptionItemInput = {
  medicine: string;
  dose?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  replaced_medicine?: string;
};

export type Prescription = {
  id: number;
  patient_id: number;
  doctor_name: string;
  status: "confirmed" | "cancelled";
  notes: string | null;
  created_at: string;
  cancelled_at: string | null;
  items: (PrescriptionItemInput & { generic: string | null })[];
  overrides: { alert_id: string; severity: string; title: string; justification: string }[];
};
