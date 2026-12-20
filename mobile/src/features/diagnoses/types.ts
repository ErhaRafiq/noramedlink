export type Severity = "mild" | "moderate" | "severe";
export type TestUrgency = "routine" | "soon" | "urgent";
export type RichDoc = { type?: string; content?: unknown[] } | null;

export type DiagnosisVersion = {
  version: number;
  title: string;
  icd_code: string | null;
  severity: Severity;
  patient_summary: string;
  notes_doc: RichDoc;
  symptoms: string[];
  advice: string | null;
  follow_up_date: string | null;
};

export type DiagnosisMedicine = {
  id: number;
  doctor_name: string;
  status: string;
  created_at: string;
  items: {
    medicine: string;
    generic: string | null;
    how_to_take: string;
    duration: string | null;
    instructions: string | null;
  }[];
};

export type PatientDiagnosis = {
  id: number;
  doctor_id: number | null;
  doctor_name: string;
  status: "published" | "resolved";
  is_new: boolean;
  published_at: string | null;
  resolved_at: string | null;
  updated_at: string;
  current: DiagnosisVersion;
  medicines: DiagnosisMedicine[];
  note: string;
};

export type TestOrder = {
  id: number;
  doctor_id: number | null;
  doctor_name: string;
  name: string;
  reason: string;
  urgency: TestUrgency;
  prep: string | null;
  due_date: string | null;
  status: "suggested" | "done" | "cancelled";
  done_at: string | null;
  report: { id: number; title: string } | null;
  is_new: boolean;
};

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
