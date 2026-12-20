export type UserRole = "patient" | "doctor" | "admin";

export type AuthUser = {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  phone: string;
  is_email_verified: boolean;
  is_identity_verified: boolean;
  verification_status: "pending" | "verified" | "rejected" | string;
  /** Path of the person's picture on the API (e.g. "avatars/12?v=..."), or null when there is none. */
  avatar_url?: string | null;
};

/** What sign-in and sign-up return to the browser: the user only. The tokens stay in HttpOnly cookies. */
export type AuthResponse = {
  user: AuthUser;
};

export type SignupPayload = {
  role: UserRole;
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
  phone: string;
  cnic?: string;
  date_of_birth?: string;
  gender?: string;
  pmdc_number?: string;
  specialization?: string;
  hospital_name?: string;
  admin_invite_code?: string;
};

/** A page of a paginated list endpoint (backend/pagination.py). */
export type Page<T> = {
  items: T[];
  /** Rows matching the filters, across all pages. */
  total: number;
  limit: number;
  offset: number;
};

export type AdminAlert = {
  id: number;
  kind: string;
  severity: "info" | "warning" | "critical" | string;
  title: string;
  body: string;
  subject_user_id: number | null;
  created_at: string;
};

export type AdminCharts = {
  days: number;
  series: Array<{ date: string; appointments: number; signups: number }>;
  doctorsByCity: Array<{ city: string; count: number }>;
  doctorsByStatus: Record<string, number>;
  pmdcVerified: number;
};

export type AdminDashboardStats = {
  totalUsers: number;
  totalPatients: number;
  activeUsers: number;
  activeDoctors: number;
  reportsUploaded: number;
  appointmentsToday: number;
  pendingDoctors: number;
};

/** Structured allergies, diagnoses and long-term conditions (backend/services/health_record.py). */
export type HealthKind = "allergy" | "diagnosis" | "chronic_condition" | "family_history";

export type HealthEntry = {
  id: number;
  kind: HealthKind;
  name: string;
  note: string | null;
  /** Allergies only. */
  severity: "mild" | "moderate" | "severe" | null;
  since: string | null;
  /** Removed entries are not listed. */
  status: "active" | "resolved";
  added_by_role: "patient" | "doctor";
  /** The doctor's name, when a doctor added it. */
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

/** One audit log row as an administrator sees it. */
export type AuditLogRow = {
  id: number;
  action: string;
  action_label: string;
  actor_id: number | null;
  actor_name: string | null;
  actor_role: "patient" | "doctor" | "admin";
  patient_id: number | null;
  patient_name: string | null;
  target_type: string | null;
  target_id: number | null;
  detail: string;
  created_at: string;
};

/** One row of a patient's own access history (who else viewed or changed their record). */
export type AccessHistoryRow = {
  id: number;
  action: string;
  action_label: string;
  actor_name: string | null;
  actor_role: "doctor" | "admin";
  detail: string;
  created_at: string;
};

/** Symptom checker (backend/services/symptom_checker.py): rules only, advisory. */
export type SpecialtySuggestion = {
  specialty: string;
  /** What this kind of doctor looks after, in everyday words. */
  plain: string;
  /** The words that pointed here; empty for the general fallback. */
  matched: string[];
  fallback: boolean;
  /** Verified doctors only, best first. */
  doctors: AppointmentDoctor[];
};

export type SymptomCheck = {
  /** True: show the emergency notice and nothing to book. */
  emergency: boolean;
  emergency_notice: string | null;
  warning_signs: string[];
  suggestions: SpecialtySuggestion[];
  advisory: string;
};

export type SymptomStats = {
  total: number;
  emergencies: number;
  last_7_days: number;
  by_specialty: { specialty: string; count: number }[];
};

export type AdminUser = {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  isEmailVerified: boolean;
  isIdentityVerified: boolean;
  createdAt: string;
  updatedAt: string;
};

export type PmdcOutcome = "verified" | "inactive" | "name_mismatch" | "not_found" | "format_invalid" | "manual" | "demo";

/** Where a doctor's PMDC verification stands (backend/services/pmdc.py). */
export type PmdcStatus = {
  /** As the doctor entered it. */
  number: string;
  /** The form the register searches on (12345-P); null: the number does not fit. */
  searchable: string | null;
  format_ok: boolean;
  verified: boolean;
  outcome: PmdcOutcome | null;
  message: string;
  /** As the register spells it, so the administrator can compare. */
  register_name: string | null;
  register_status: string | null;
  checked_at: string | null;
  checked_by_name: string | null;
  /** The reason for a decision by hand. */
  note: string | null;
  /** A seeded demo doctor: the verification was simulated and nothing was checked on the register. */
  demo: boolean;
  /** register, admin or demo seed. */
  source: string | null;
};

export type AdminDoctor = {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phone: string;
  pmdcNumber: string;
  specialization: string;
  hospitalName: string;
  verificationStatus: string;
  createdAt: string;
  pmdc: PmdcStatus;
};

/** One row of the administrator's doctor list (GET /api/admin/doctors). */
export type AdminDoctorRow = {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  phone: string;
  specialization: string;
  hospital_name: string;
  verification_status: "pending" | "approved" | "rejected" | string;
  created_at: string;
  pmdc: PmdcStatus;
};

export type AdminActivity = {
  id: string;
  type: "user" | "report" | "appointment" | string;
  title: string;
  description: string;
  createdAt: string;
};

export type MedicalDocument = {
  id: number;
  patient_id: number;
  department_id?: number | null;
  department_name?: string;
  department_slug?: string;
  category: string;
  title: string;
  original_file_name?: string;
  original_filename: string;
  file_url?: string;
  stored_file_path: string;
  // Short-lived signed link to the file (or an embedded data: image); null if no file.
  file_access_url?: string | null;
  file_type: string;
  upload_date: string;
  updated_at?: string;
  ocr_status: string;
  ocr_confidence?: number | null;
  extracted_text?: string | null;
  formatted_text?: string | null;
  ocr_raw_text: string | null;
  ocr_cleaned_text: string | null;
  possible_report_type: string | null;
  detected_keywords: string[];
  structured_sections: Record<string, string>;
  structured_data_json?: {
    image_reading?: ImageReading;
    fields?: Record<string, string>;
    department?: string;
    department_slug?: string;
    detected_keywords?: string[];
    summary?: string;
    bio_bert_entities?: MedicalEntity[];
    rule_warnings?: RuleWarning[];
    rule_validation?: Record<string, unknown>;
    ai_summary?: AiClinicalSummary;
    llm_self_check?: Record<string, unknown>;
    confidence_level?: string;
    error?: string;
    uncertain_values?: UncertainValue[];
    text_edited_by_patient?: boolean;
    [key: string]: unknown;
  };
  summary?: string | null;
  extracted_entities?: MedicalEntity[];
  rule_warnings?: RuleWarning[];
  validation_status?: "SAFE" | "CAUTION" | "HIGH_RISK" | string;
  validation_results?: Record<string, unknown>;
  clinical_summary_json?: AiClinicalSummary;
  llm_self_check?: Record<string, unknown>;
  summary_source?: string;
  ai_summary: string | null;
  patient_summary?: string | null;
  /** Who wrote patient_summary: "gemini", "openai", "groq" or "rule_based". */
  patient_summary_source?: string | null;
  conditions_mentioned?: ConditionMentioned[];
};

/** A condition the report mentions, with its everyday name. Mentioned in the report, not a diagnosis. */
/** The patient's health flags: what the fixed rules found in their own reports, in everyday words. */
export type HealthFlagReport = {
  report_id: number;
  report_title: string;
  upload_date: string;
  severity: "HIGH_RISK" | "CAUTION";
  messages: string[];
};

export type HealthFlags = {
  reports: HealthFlagReport[];
  high_risk_reports: number;
  conditions_mentioned: (ConditionMentioned & { report_ids: number[] })[];
};

export type ConditionMentioned = {
  name: string;
  plain: string;
  chronic: boolean;
};

/** A number OCR read with low confidence (below 0.90), still in the text as read. */
export type UncertainValue = {
  page?: number | null;
  line: string;
  text: string;
  score: number;
};

export type MedicalEntity = {
  text: string;
  label: string;
  confidence: number;
  source?: string;
};

export type RuleWarning = {
  code: string;
  severity: "SAFE" | "CAUTION" | "HIGH_RISK" | string;
  message: string;
  evidence?: string;
  /** The same alert in everyday words, for patients (the clinical message is for doctors). */
  patient_message?: string;
};

export type AiClinicalSummary = {
  patient_overview?: string;
  key_findings?: string[];
  detected_diseases?: string[];
  medicines?: string[];
  risks_alerts?: string[];
  doctor_notes?: string[];
  confidence_level?: string;
  missing_data?: string[];
  summary?: string;
  [key: string]: unknown;
};

export type DepartmentTile = {
  id: number;
  name: string;
  slug: string;
  icon: string | null;
  description: string | null;
  total_reports: number;
  latest_upload_date: string | null;
  preview_text: string | null;
  health_status?: string;
  risk_level?: "Low" | "Medium" | "High" | string;
  validation_status?: "SAFE" | "CAUTION" | "HIGH_RISK" | string;
};

export type PatientVitals = {
  id: number;
  user_id: number;
  blood_pressure: string;
  sugar_level: string;
  created_at: string;
};

export type DailyVital = {
  id: number;
  patient_id: number;
  blood_pressure_systolic: number;
  blood_pressure_diastolic: number;
  heart_rate: number | null;
  spo2: number | null;
  temperature: number | null;
  sugar_level: number | null;
  weight: number | null;
  recorded_at: string;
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

export type MedicineStreak = {
  current_streak: number;
  best_streak: number;
  today_taken: number;
  today_total: number;
  milestones_reached: number[];
};

export type AppointmentDoctor = {
  id: number;
  doctor_id: number | null;
  name: string;
  avatar_url?: string | null;
  specialty: string;
  location: string;
  /** Real average of patients' ratings; null until someone has rated. */
  rating: number | null;
  rating_count: number;
  available_today: boolean;
  /** The first open slot in the next two weeks; null: none. */
  next_available: string | null;
  /** The doctor has published weekly availability. */
  has_schedule: boolean;
  /** Whole PKR, set by the doctor; null: not set, so it cannot be paid online. */
  consultation_fee: number | null;
  qualifications: string | null;
  experience_years: number | null;
  bio: string | null;
  city: string | null;
  languages: string[];
  consultation_modes: ConsultationMode[];
  /** The registration number was found ACTIVE on the PMDC public register under this name. */
  pmdc_verified: boolean;
  pmdc_checked_at: string | null;
  gender: DoctorGender | null;
  /** Whole PKR; null: not set. */
  home_visit_fee: number | null;
  /** A seeded demo doctor: the PMDC badge is simulated. */
  is_demo: boolean;
  source: "registered";
};

export type DoctorGender = "male" | "female";

export type Appointment = {
  id: number;
  user_id: number;
  doctor_id: number | null;
  doctor_name: string;
  specialty?: string | null;
  reason?: string | null;
  date: string;
  duration_minutes: number;
  mode: ConsultationMode;
  /** The video-call link of an online visit: the patient gets it only from 15 minutes before the start. */
  meeting_url?: string | null;
  has_meeting_link?: boolean;
  /** BOOKED, then COMPLETED, NO_SHOW or CANCELLED. */
  status: string;
  /** Completed visits can be rated once. */
  reviewed: boolean;
  /** PENDING until Stripe confirms payment, then PAID. */
  payment_status: string;
  notes: string | null;
  /** The doctor's current fee in whole PKR; null: not set. */
  consultation_fee: number | null;
  created_at: string;
  updated_at: string;
};

/** A consultation payment (backend/services/payments.py). Only Stripe's webhook sets PAID. */
export type Payment = {
  id: number;
  user_id: number;
  appointment_id: number | null;
  amount: number;
  currency: string;
  method: string;
  purpose: string;
  /** REFUND_PENDING: asked Stripe; REFUNDED: Stripe confirmed; REFUND_FAILED: needs the patient to contact support. */
  status: "PENDING" | "PAID" | "FAILED" | "EXPIRED" | "REFUND_PENDING" | "REFUNDED" | "REFUND_FAILED" | string;
  reference: string;
  invoice_number: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CheckoutResponse = {
  payment: Payment;
  /** Stripe's hosted payment page. */
  checkout_url: string;
};

export type AppointmentBookingResponse = {
  message: string;
  appointment: Appointment;
  dashboard_access_granted: boolean;
  award?: Award | null;
};

export type DoctorOption = {
  id: number;
  name: string;
  specialty: string;
  hospitalName: string;
  rating: number | null;
  availableToday: boolean | null;
  source: "registered";
};

/** POST /nlp/summarize and /nlp/summarize/saved-reports. */
export type SummaryResponse = {
  summary: string;
  method: "gemini" | "openai" | "groq" | "rule_based";
  warning: string | null;
  /** Values and terms found in the text, as written. */
  key_findings: string[];
  /** Alerts from the backend's deterministic report rules only. */
  risk_indicators: string[];
  recommendations: string[];
};

export type DoctorDashboard = {
  doctor: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    specialization: string;
    hospital_name: string;
    verification_status: string;
    /** Whole PKR, what patients pay online; null: not set yet. */
    consultation_fee: number | null;
  };
};

/** GET /doctor/overview: the doctor's appointments and emergency visits, plus medical
 *  data only for patients who granted access with a one-time code. */
export type DoctorOverview = {
  doctor: { id: number; name: string; email: string; role: string };
  stats: {
    appointments: number;
    patients: number;
    emergencyBookings: number;
    medicalRecords: number;
    medications: number;
  };
  appointments: Array<{
    id: number;
    userId: number;
    date: string;
    durationMinutes: number;
    mode: ConsultationMode;
    meetingUrl: string | null;
    /** BOOKED, then COMPLETED, NO_SHOW or CANCELLED. */
    status: string;
    paymentStatus: string;
    patientName: string;
    patientEmail: string;
    hasDashboardAccess: boolean;
    accessExpiresAt: string | null;
  }>;
  emergencyBookings: Array<{
    id: number;
    userId: number;
    patientName: string;
    phone: string;
    address: string;
    symptoms: string;
    status: string;
    estimatedMinutes: number;
    createdAt: string;
    hasDashboardAccess: boolean;
    accessExpiresAt: string | null;
  }>;
  patients: Array<{
    id: number;
    name: string;
    email: string;
    latestVitals: { bloodPressure: string; sugarLevel: string; createdAt: string } | null;
    recordCount: number;
    appointmentCount: number;
    accessExpiresAt: string;
  }>;
  medicalRecords: Array<{
    id: number;
    userId: number;
    title: string;
    fileName: string;
    scanStatus: string;
    extractedText: string | null;
    department: string;
    summary: string | null;
    validationStatus: string | null;
    createdAt: string;
    patientName: string;
  }>;
  medications: Array<{
    id: number;
    userId: number;
    name: string;
    dosage: string;
    status: string;
    createdAt: string;
    patientName: string;
  }>;
};

/** Clinical summary for doctors (GET /doctor/patients/{id}/clinical-summary). Built by fixed rules. */
export type ClinicalSummaryVersionMeta = {
  version: number;
  generated_at: string;
  trigger: string;
  source: "rule_based" | string;
  is_current: boolean;
};

/** Where a flag or item came from: a report (title, printed date) or values entered in the app. */
export type ClinicalSource = {
  report_id: number | string;
  title?: string | null;
  date?: string | null;
  date_source?: string | null;
  kind?: "report" | "vitals" | "body" | string;
  printed?: string;
  medicine?: string;
  dose?: string | null;
  frequency?: string | null;
};

/** A flag set by the fixed rules (backend/services/icse/flags.py). */
export type ClinicalFlag = {
  code: string;
  kind: "result" | "persistent" | "trend" | "chronic_condition" | "ongoing_treatment" | "high_alert_medicine" | "check_original" | string;
  severity: "HIGH_RISK" | "CAUTION" | "INFO";
  subject: string;
  message: string;
  reason: string;
  rule?: string;
  sources: ClinicalSource[];
};

export type ClinicalCondition = {
  name: string;
  icd10?: string | null;
  chronic?: boolean;
  relatives?: string[];
  sources: ClinicalSource[];
};

export type PregnancyStatus = "pregnant" | "not_pregnant" | "not_recorded";

export type PregnancyState = {
  status: PregnancyStatus;
  set_on: string | null;
  set_by_role: string | null;
  /** An old "pregnant" status counts as not recorded: ask for an update. */
  expired: boolean;
  max_months: number;
};

/** One dated weight and/or height reading (backend/routers/body_measurements.py). Weight is always kg. */
export type BodyMeasurement = {
  id: number;
  weight_kg: number | null;
  height_cm: number | null;
  measured_on: string;
  added_by_role: "patient" | "doctor";
  added_by_name: string | null;
  created_at: string;
};

export type BodyMeasurementInput = { weight?: number; weight_unit?: "kg" | "lb"; height_cm?: number; measured_on?: string };
/** Only the fields that are sent change; null clears the weight or the height. */
export type BodyMeasurementChanges = { weight?: number | null; weight_unit?: "kg" | "lb"; height_cm?: number | null; measured_on?: string };

export type BodyLatest = { value: number; measured_on: string; added_by_role: "patient" | "doctor" };

export type BodyWeightChange = {
  percent: number;
  from_kg: number;
  from_date: string;
  to_kg: number;
  to_date: string;
  window_days: number;
  threshold_percent: number;
  wording: string;
  basis: string;
};

/** What the patient sees: the latest values and the BMI as a number, with neutral wording. */
export type BodySummary = {
  weight: BodyLatest | null;
  height: BodyLatest | null;
  bmi: number | null;
  bmi_note: string | null;
};

/** What a doctor sees: the category (or why there is none), the pregnancy status and the weight-change flags. */
export type DoctorBodySummary = BodySummary & {
  bmi_category: string | null;
  bmi_category_note: string | null;
  bmi_asian_note: string | null;
  pregnancy: PregnancyState;
  weight_current: boolean | null;
  weight_max_age_days: number;
  weight_change_flags: BodyWeightChange[];
  change_since_previous: BodyWeightChange | null;
  disclaimer: string;
};

/** One weight or height reading in the summary, with its date and who entered it. */
export type ClinicalBodyReading = { value: number; date: string; entered_by: string; source: string };

export type ClinicalWeightChange = {
  percent: number;
  from_kg: number;
  from_date: string;
  to_kg: number;
  to_date: string;
  window_days: number;
  threshold_percent: number;
  wording: string;
  basis: string;
};

/** The body measurements section (backend/services/icse/body.py); null when the summary was built without it. */
export type ClinicalBody = {
  source: string;
  weight: ClinicalBodyReading | null;
  height: ClinicalBodyReading | null;
  weight_current: boolean | null;
  weight_max_age_days: number;
  app_rule: string;
  bmi: {
    value: number;
    band: string | null;
    band_note: string | null;
    asian_note: string | null;
    weight_date: string;
    height_date: string;
  } | null;
  weight_history: { date: string; value: number; entered_by: string }[];
  weight_change_flags: ClinicalWeightChange[];
  change_since_previous: ClinicalWeightChange | null;
  pregnancy: { status: "pregnant" | "not_pregnant" | "not_recorded"; set_on: string | null; set_by_role: string | null; expired: boolean; max_months: number };
};

/** queued/writing: still being written; ready: the paragraph passed every check; rejected/failed: the rule wording stays. */
export type ClinicalSummaryAi = {
  status: "queued" | "writing" | "ready" | "rejected" | "failed";
  label?: string;
  reason?: string | null;
  reason_codes?: string[];
};

/** The sections of a clinical summary (backend/services/icse/summary.py). */
export type ClinicalSummaryContent = {
  section_limit?: number;
  key_findings: {
    text: string;
    source: string;
    rule_text?: string;
    ai_not_used?: string | null;
    /** The AI paragraph's progress (MedGemma, written in the background); absent when the model is off. */
    ai?: ClinicalSummaryAi;
  };
  abnormal_results: ClinicalFlag[];
  conditions: ClinicalCondition[];
  family_history: ClinicalCondition[];
  medications: {
    from_app: { name: string; dosage?: string | null; list?: string; start_date?: string | null; end_date?: string | null }[];
    from_reports: ClinicalSource[];
    stopped_in_reports: string[];
  };
  allergies: { status: "listed" | "none_recorded" | "not_recorded"; items: { name: string; sources: ClinicalSource[] }[]; no_known_allergies_in: ClinicalSource[] };
  body?: ClinicalBody | null;
  flags: ClinicalFlag[];
  check_original: ClinicalFlag[];
  missing_data: string[];
  notes: string[];
};

export type ClinicalSummaryVersion = ClinicalSummaryVersionMeta & {
  patient_id: number;
  summary_text: string;
  content: ClinicalSummaryContent;
  note: string;
};

export type ClinicalSummaryStatus = {
  patient_id: number;
  summary: ClinicalSummaryVersion | null;
  out_of_date: boolean;
  pending_change: string | null;
};

export type ClinicalSummaryRegenerateResult = {
  summary: ClinicalSummaryVersion;
  created: boolean;
};

/* --- Medication safety and prescribing (MSCIE, Module 4) ------------------------------------- */

export type MedicineOption = { name: string; generic: string; brand: string | null; classes: string[]; match: number };

export type SafetySeverity = "contraindicated" | "major" | "moderate" | "minor" | "info";

/** One alert, set by fixed rules; every one has its rule, evidence from the record and sources. */
export type SafetyAlert = {
  id: string;
  rule_id: string;
  kind: "allergy" | "interaction" | "duplicate" | "contraindication" | "dose" | "previous_response" | "high_alert" | "no_data" | string;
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
  classes: string[];
  use: string;
  reason: string;
  sources: { label: string }[];
  alerts: SafetyAlert[];
  score: number;
  breakdown: { factor: string; value: number; weight: number; contribution: number; reason: string }[];
};

export type CheckedItem = {
  medicine: string;
  resolved: { name: string; generics: string[]; classes: string[]; high_alert: boolean; known: boolean };
  dose: string | null;
  frequency: string | null;
  duration: string | null;
  alerts: SafetyAlert[];
  worst: SafetySeverity | null;
  alternatives: RankedAlternative[];
};

export type MedicationCheck = {
  context: {
    medicines: { name: string; known: boolean; source: string; date: string | null }[];
    conditions: { name: string; source: string }[];
    allergies: { name: string; source: string }[];
    allergy_status: "listed" | "none_recorded" | "not_recorded";
    labs: { test: string; value: number; unit: string; date: string | null; source: string }[];
    previous: { generic: string; problem: boolean; note: string }[];
    pregnancy: PregnancyStatus;
    age: number | null;
    /** The weight the dose check used (null when none is recorded); `current` is false past the app rule (demo) window. */
    weight: { value: number; date: string; entered_by: string; current: boolean; max_age_days: number } | null;
    /** Cockcroft-Gault, information only: it never changes an alert. `missing` names the inputs that are absent. */
    creatinine_clearance: {
      value: number | null;
      missing: string[];
      inputs: { age: number | null; sex: string | null; weight_kg: number | null; weight_date: string | null; creatinine_mg_dl: number | null; creatinine_date: string | null };
      note: string;
    };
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
  doctor_id: number | null;
  doctor_name: string;
  status: "confirmed" | "cancelled";
  notes: string | null;
  created_at: string;
  cancelled_at: string | null;
  items: (PrescriptionItemInput & { generic: string | null })[];
  overrides: { alert_id: string; severity: string; title: string; justification: string; created_at: string }[];
  alerts_at_confirmation: SafetyAlert[];
};

export type PatientPrescription = {
  id: number;
  doctor_name: string;
  status: "confirmed" | "cancelled";
  created_at: string;
  items: { medicine: string; generic: string | null; how_to_take: string; duration: string | null; instructions: string | null }[];
};

export type LabelEvidence = {
  generic: string;
  available: boolean;
  reason?: string | null;
  sections?: Record<string, string | null> | null;
  effective_time?: string | null;
  source?: string | null;
};

export type ConsultationMode = "online" | "in_clinic" | "home";

/** GET /profile: the signed-in user's own profile (backend/services/profiles.py). */
export type Profile = {
  account: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    role: UserRole;
    created_at: string;
    /** The emailed link was used (or the address proved itself in a password reset). */
    email_verified: boolean;
    /** An email 5 minutes before each appointment. */
    email_reminders: boolean;
  };
  patient: PatientProfile | null;
  doctor: DoctorProfile | null;
  /** Counts of what is linked to this profile. */
  activity: { reports: number; appointments: number; prescriptions: number; payments: number };
};

export type PatientProfile = {
  date_of_birth: string;
  age: number;
  gender: string;
  /** The CNIC is collected at signup and never shown in full again. */
  cnic_masked: string;
  city: string | null;
  address: string | null;
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  /** The newest weight and height on the body-measurement history; null when none is recorded. */
  latest_weight_kg: number | null;
  latest_weight_date: string | null;
  latest_height_cm: number | null;
  latest_height_date: string | null;
  pregnancy: PregnancyState | null;
};

export type DoctorProfile = {
  pmdc_number: string;
  specialization: string;
  verification_status: string;
  hospital_name: string;
  city: string | null;
  qualifications: string | null;
  experience_years: number | null;
  bio: string | null;
  languages: string[];
  consultation_modes: ConsultationMode[];
  consultation_fee: number | null;
  pmdc_verified: boolean;
  pmdc_outcome: PmdcOutcome | null;
  pmdc_checked_at: string | null;
  gender: DoctorGender | null;
  home_visit_fee: number | null;
  is_demo: boolean;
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

export type DoctorProfileInput = {
  hospital_name: string;
  city: string | null;
  qualifications: string | null;
  experience_years: number | null;
  bio: string | null;
  languages: string[];
  consultation_modes: ConsultationMode[];
  consultation_fee: number | null;
  gender: DoctorGender | null;
};

/** One bookable time: `available` is false when it is taken or too soon. */
export type Slot = { start: string; end: string; available: boolean };
export type DaySlots = { day: string; slots: Slot[] };
export type SlotsResponse = { timezone: string; days: DaySlots[] };

export type AvailabilityWindow = { weekday: number; start_time: string; end_time: string; slot_minutes: number };
export type Availability = {
  timezone: string;
  slot_choices: number[];
  gap_choices: number[];
  /** The doctor's ONE appointment length, and the idle gap between patients. */
  appointment_minutes: number;
  gap_minutes: number;
  windows: AvailabilityWindow[];
};

export type Place = { name: string; address: string; city: string; latitude: number; longitude: number };
export type ClinicLocation = { clinic_name: string; address: string | null; city: string | null; latitude: number | null; longitude: number | null };
export type ClinicLocationInput = { clinic_name: string; address: string; city: string | null; latitude: number; longitude: number };

export type Review = { rating: number; comment: string | null; created_at: string };

export type NotificationCategory = "appointments" | "home_visits" | "payments" | "records" | "account" | "admin";

export type AppNotification = {
  id: number;
  kind: string;
  title: string;
  body: string;
  appointment_id: number | null;
  category: NotificationCategory;
  /** A page inside the app this notification leads to. */
  link: string | null;
  read: boolean;
  read_at: string | null;
  /** When it became visible: the reminder time, or when it was created. */
  at: string;
};
export type NotificationPage = { items: AppNotification[]; total: number; limit: number; offset: number; unread: number };

export type DoctorSort = "soonest" | "rating" | "fee" | "experience" | "name";
export type DoctorSearch = {
  query?: string;
  specialty?: string;
  city?: string;
  mode?: ConsultationMode;
  availableToday?: boolean;
  maxFee?: number;
  minRating?: number;
  sort?: DoctorSort;
  /** Only doctors found on the PMDC register. */
  pmdcVerified?: boolean;
  /** Only female or only male doctors. */
  gender?: DoctorGender;
};

export type FileText = {
  text: string;
  truncated: boolean;
  source: "ocr" | "text_layer";
  confidence: number | null;
  uncertain: string[];
  uncertain_count: number;
};

export type ExplainPosition = "above" | "below" | "within" | "unknown" | "unreadable";
export type ExplainGauge = { min: number; max: number; low: number | null; high: number | null; value: number };
export type ExplainResult = {
  key: string;
  name: string;
  medical_name: string;
  printed: string | null;
  report_mark: "high" | "low" | null;
  what_it_is: string | null;
  position: ExplainPosition;
  range_text: string | null;
  where: string;
  meaning: string | null;
  urgent: boolean;
  urgent_note: string | null;
  note: string | null;
  gauge: ExplainGauge | null;
};
export type ReportExplanation = {
  readable: boolean;
  headline: string;
  attention: { text: string; urgent: boolean }[];
  results: ExplainResult[];
  insights: { title: string; text: string }[];
  conditions: { name: string; medical_name: string; chronic: boolean; explain: string | null }[];
  medicines: { name: string; details: string | null; stopped: boolean }[];
  glossary: { term: string; plain: string; explain: string }[];
  questions: string[];
  suggestions: string[];
  disclaimer: string;
};
export type AskTurn = { role: "patient" | "assistant"; text: string };
export type AskAnswer = {
  answer: string;
  source: string;
  intent: string;
  emergency: boolean;
  topics: string[];
  followups: string[];
  disclaimer: string;
};

// --- Patient help chat ---
export type HelpChatTurn = { role: "patient" | "assistant"; text: string };
export type HelpChatLink = { label: string; href: string };
export type HelpChatAnswer = {
  answer: string;
  /** "rules" for fixed wording, otherwise the name of the AI that wrote it. */
  source: string;
  emergency: boolean;
  suggestions: HelpChatLink[];
  disclaimer: string;
};

// --- Home visits (Module 6) ---

export type HomeVisitStatus =
  | "offered"
  | "accepted"
  | "en_route"
  | "arrived"
  | "completed"
  | "closed"
  | "cancelled"
  | "declined"
  | "no_doctor_found"
  | "expired"
  | "referred_emergency";

/** Where the patient is: from the browser (with its accuracy in metres) or typed by hand. Never geocoded. */
export type HomeVisitPlace = {
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  source: "device" | "manual";
};

export type HomeVisitChecklist = {
  notice: string;
  questions: Array<{ id: string; question: string }>;
};

/** What the emergency gate and the doctor search read. */
export type HomeVisitCheck = {
  reason: string;
  /** Every checklist question id with true (yes) or false (no). */
  checklist: Record<string, boolean>;
  location: HomeVisitPlace;
  /** Only female or only male doctors; left out: any. */
  doctor_gender?: "female" | "male";
};

export type HomeVisitCreate = HomeVisitCheck & {
  mode: "auto" | "choose";
  doctor_id?: number;
  phone: string;
  address_text: string;
};

export type HomeVisitDoctor = { id: number; name: string; specialty: string; hospital: string | null };

export type HomeVisitChoice = {
  doctor_id: number;
  name: string;
  specialty: string;
  hospital: string | null;
  /** "straight-line distance, about 3 km" */
  distance: string;
  availability: "now" | "soon";
  /** The doctor's listed fee in PKR, or null when they have not set one. Information only: nothing is paid here. */
  consultation_fee: number | null;
  /** The doctor's home-visit fee in PKR, or null when not set. */
  home_visit_fee: number | null;
  gender: DoctorGender | null;
  pmdc_verified: boolean;
  /** A seeded demo doctor: the PMDC badge is simulated. */
  is_demo: boolean;
};

export type HomeVisitSummary = { findings: string; advice: string; follow_up: string };

/** The patient's view of their own request: no coordinates; the doctor appears once chosen or matched. */
export type PatientHomeVisit = {
  id: number;
  status: HomeVisitStatus;
  status_label: string;
  mode: "auto" | "choose";
  reason: string;
  specialty: string;
  address_text: string;
  location: string;
  doctor: HomeVisitDoctor | null;
  offered_to_count: number;
  offer_expires_at: string | null;
  /** Only what the doctor typed when they set out. */
  eta: { minutes: number; label: string } | null;
  summary: HomeVisitSummary | null;
  emergency_notice: string | null;
  created_at: string;
  accepted_at: string | null;
  en_route_at: string | null;
  arrived_at: string | null;
  completed_at: string | null;
  closed_at: string | null;
  ended_at: string | null;
};

export type HomeVisitOutcome = {
  outcome: "emergency" | "not_suitable" | "created" | "doctors";
  message: string;
  red_flags: string[];
  visit: PatientHomeVisit | null;
  doctors: HomeVisitChoice[];
  specialty: string | null;
};

/** A request from before the home-visit service (read-only). */
export type LegacyHomeVisitRequest = { id: number; created_at: string; symptoms: string; address: string; note: string };

// Home visits, the doctor's side.

export type HomeVisitSettings = {
  enabled: boolean;
  radius_km: number | null;
  latitude: number | null;
  longitude: number | null;
  /** Whole PKR; null: not set. */
  home_visit_fee: number | null;
  note: string;
};

export type HomeVisitSettingsInput = Pick<HomeVisitSettings, "enabled" | "radius_km" | "latitude" | "longitude" | "home_visit_fee">;

/** A request waiting for this doctor's answer: no name, phone or address yet. */
export type DoctorHomeVisitOffer = {
  id: number;
  reason: string;
  specialty: string;
  /** "straight-line distance, about 3 km" */
  distance: string;
  expires_at: string;
  created_at: string;
};

/** The patient as the matched doctor sees them: contact details only while the visit is live. */
export type DoctorHomeVisit = {
  id: number;
  status: HomeVisitStatus;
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
  summary: HomeVisitSummary | null;
  created_at: string;
  accepted_at: string | null;
  en_route_at: string | null;
  arrived_at: string | null;
  completed_at: string | null;
  closed_at: string | null;
  ended_at: string | null;
};

export type HomeVisitRef = { id: number; status: string; message: string };

/** Why a doctor cancels: fixed choices (the audit log keeps no free text). */
export const HOME_VISIT_CANCEL_REASONS = {
  unwell: "I am unwell",
  urgent_elsewhere: "An urgent case elsewhere",
  too_far: "Too far to reach",
  patient_unreachable: "The patient could not be reached",
  other: "Another reason",
} as const;
export type HomeVisitCancelReason = keyof typeof HOME_VISIT_CANCEL_REASONS;

/**
 * One real clinic or doctor from the "near you" list: a public Google Maps listing that Nora has not checked, with no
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

// --- Cycle tracking (female patients only; backend/routers/cycle.py) ---

export type CycleGoal = "track" | "conceive" | "health";
export type CycleLateChoice = "missed" | "forgot" | "pregnant_possible";
export type CycleSettings = {
  usual_cycle_length: number;
  usual_period_length: number;
  share_with_doctors: boolean;
  goal: CycleGoal | null;
  discreet: boolean;
  late_choice: CycleLateChoice | null;
};
export type CycleSettingsInput = {
  usual_cycle_length: number;
  usual_period_length: number;
  share_with_doctors?: boolean;
  goal?: CycleGoal | null;
  discreet?: boolean;
  last_period_start?: string | null;
};
export type CyclePeriod = { id: number; start_date: string; end_date: string | null; length_days: number | null; ongoing: boolean; gap_flag: string | null };
export type CyclePrediction = {
  next_period: string;
  range_start: string;
  range_end: string;
  ovulation: string;
  fertile_start: string;
  fertile_end: string;
  cycle_length: number;
  confidence: "low" | "medium" | "high";
  based_on_cycles: number;
  confidence_reason: string;
};
export type CycleToday = { kind: string; headline: string; cycle_day: number | null; phase: string | null; days: number | null; late_needs_answer: boolean };
export type CycleAverages = {
  cycles_counted: number;
  cycle_length: number | null;
  period_length: number | null;
  shortest_cycle: number | null;
  longest_cycle: number | null;
  variation_days: number | null;
  regularity: "regular" | "irregular" | null;
};
export type CycleWarning = { code: string; text: string };
export type CycleOverview = {
  available: boolean;
  set_up: boolean;
  paused: boolean;
  today_date: string | null;
  settings: CycleSettings | null;
  today: CycleToday | null;
  prediction: CyclePrediction | null;
  averages: CycleAverages | null;
  warnings: CycleWarning[];
  current_period: CyclePeriod | null;
  last_period_start: string | null;
  note: string | null;
};
export type CycleCalendarDay = {
  day: string;
  period: boolean;
  predicted_period: boolean;
  fertile: boolean;
  ovulation: boolean;
  logged: boolean;
  flow: string | null;
};
export type CycleCalendar = { month: string; paused: boolean; days: CycleCalendarDay[] };
export type CycleDayLog = {
  log_date: string;
  flow: string | null;
  symptoms: string[];
  moods: string[];
  temperature_c: number | null;
  note: string | null;
  discharge: string | null;
  sex: boolean | null;
  sleep: string | null;
  energy: string | null;
  lh_test: string | null;
};
export type CycleInsights = {
  paused: boolean;
  cycle_lengths: { start: string; length: number; counted: boolean }[];
  symptoms_by_phase: Record<string, { symptom: string; days: number }[]>;
  tips: Record<string, string>;
  current_phase: string | null;
  note: string | null;
};
export type CycleDayLogInput = Omit<CycleDayLog, "log_date">;
/** What a doctor sees: never daily logs, symptoms, moods or notes. */
export type CycleDoctorSummary = {
  shared: boolean;
  paused: boolean;
  last_period_start: string | null;
  averages: CycleAverages | null;
  warnings: CycleWarning[];
  note: string | null;
};

// --- Health tracker: blood pressure, blood sugar, weight and BMI ---
export type VitalsKind = "bp" | "sugar" | "weight";
export type VitalCategory = { key: string; label: string; tone: "ok" | "watch" | "high" | "urgent" | "info" };
export type VitalWarning = { code: string; level: "urgent" | "advice"; title: string; text: string };
export type SugarContext = "fasting" | "after_meal" | "random";
export type VitalReading = {
  /** null for an earlier free-text entry, which is read-only. */
  id: number | null;
  kind: "bp" | "sugar";
  systolic: number | null;
  diastolic: number | null;
  glucose_mg_dl: number | null;
  context: SugarContext | null;
  context_label: string | null;
  measured_at: string;
  note: string | null;
  earlier_entry: boolean;
  category: VitalCategory | null;
};
export type VitalReadingInput =
  | { kind: "bp"; systolic: number; diastolic: number; measured_at?: string; note?: string | null }
  | { kind: "sugar"; glucose_mg_dl: number; context: SugarContext; measured_at?: string; note?: string | null };
export type VitalsSettings = { share_with_doctors: boolean; remind_bp: boolean; remind_sugar: boolean; remind_weight: boolean };
export type VitalTrackerToday = { last: VitalReading | null; logged_today: boolean; warnings: VitalWarning[]; paused_note: string | null };
export type WeightToday = {
  last_kg: number | null;
  last_date: string | null;
  height_cm: number | null;
  bmi: number | null;
  band: VitalCategory | null;
  band_note: string | null;
  logged_today: boolean;
  warnings: VitalWarning[];
};
export type VitalsOverview = {
  pregnant: boolean;
  pregnancy_note: string | null;
  advisory_note: string;
  settings: VitalsSettings;
  bp: VitalTrackerToday;
  sugar: VitalTrackerToday;
  weight: WeightToday;
};
export type VitalStats = {
  count: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  percent_in_range: number | null;
  average_diastolic: number | null;
  highest_diastolic: number | null;
  lowest_diastolic: number | null;
};
export type VitalPoint = { at: string; systolic: number | null; diastolic: number | null; value: number | null; context: SugarContext | null };
export type VitalsTrend = { kind: VitalsKind; days: 7 | 30 | 90; points: VitalPoint[]; stats: VitalStats; paused_note: string | null };
/** What a doctor sees: numbers and categories for 30 days, never a note. */
export type VitalsDoctorTracker = { last: VitalReading | null; stats: VitalStats; warnings: VitalWarning[] };
export type VitalsDoctorSummary = {
  shared: boolean;
  pregnant: boolean | null;
  paused_note: string | null;
  bp: VitalsDoctorTracker | null;
  sugar: VitalsDoctorTracker | null;
  days: number | null;
  note: string | null;
};

// --- consultation decision support (doctor only) ---------------------------------------------------------------------
export type ConsultGap = { code: string; text: string };
export type ConsultItem = { name?: string; test?: string; date?: string | null; since?: string | null; source?: string; status?: string; text?: string };
export type ConsultHistory = {
  patient_id: number;
  history: {
    demographics: Record<string, unknown>;
    diagnoses: ConsultItem[];
    medicines: { active: ConsultItem[]; discontinued: ConsultItem[] };
    allergies: ConsultItem[];
    allergy_status: string;
    labs: (ConsultItem & { value?: string | number | null; unit?: string | null; outdated?: boolean })[];
    notes: ConsultItem[];
    treatment_responses: ConsultItem[];
    gaps: ConsultGap[];
  };
  note: string;
};
export type ConsultSymptomInput = { text: string; duration?: string | null; severity?: "mild" | "moderate" | "severe" | null };
export type ConsultVitalsInput = {
  temperature_c?: number | null;
  pulse?: number | null;
  respiratory_rate?: number | null;
  spo2?: number | null;
  systolic?: number | null;
  diastolic?: number | null;
};
export type ConsultationInput = {
  symptoms: ConsultSymptomInput[];
  observations?: string | null;
  findings: { examination?: string | null; vitals: ConsultVitalsInput };
};
export type ConsultDiagnosis = {
  id: number;
  status: string;
  source: string;
  entity_name: string | null;
  code: string;
  description: string;
  words_found: number | null;
  uncertainty: string | null;
  matched_text: string | null;
  evidence: string[];
  note: string | null;
  decided_at: string | null;
};
export type Consultation = {
  id: number;
  patient_id: number;
  status: string;
  symptoms: ConsultSymptomInput[];
  extraction: { assessment?: { sufficient: boolean; needs: string[] } };
  diagnoses: ConsultDiagnosis[];
  diagnosis_blocked: { needs?: string[] } | null;
  classifier: { installed: boolean; note: string };
  diagnosis_confirmed: boolean;
  note: string;
};
export type IcdCode = { code: string; description: string; words_found: number; uncertainty: string; matched_text: string };
export type ConsultSafety = {
  status: string;
  label: string;
  blocked: boolean;
  alerts: { rule_id: string; kind: string; severity: string; title: string; effect: string; management: string; component: string }[];
  missing: string[];
  not_checked: string[];
  notes: string[];
};
export type ConsultSource = { role: string; organisation: string; title: string; reference: string; date: string; url: string; quote: string; tier: string; review_status: string };
export type ConsultDrap = {
  status: "verified" | "partly_verified" | "not_verified" | "not_applicable";
  text: string;
  products: { generic: string; brand: string; strength: string; form: string; drap_registration_no: string; verified_date: string }[];
  disclaimer: string;
};
export type ConsultOption = {
  group: string;
  name: string;
  kind: string;
  components: string[];
  icd10: string;
  eligibility: "eligible" | "insufficient_information" | "excluded";
  tier?: string;
  tier_class?: string;
  why?: string[];
  missing?: string[];
  reasons?: string[];
  doctor_confirms?: string[];
  sources: ConsultSource[];
  safety?: ConsultSafety;
  drap?: ConsultDrap;
  ranking?: { score: number; rank?: number; factors: { factor: string; value: number; weight: number; contribution: number; reason: string }[] } | null;
};
export type ConsultResult = {
  outcome: string;
  message: string;
  code: string;
  pathway: { id: string; title: string; population: string; guideline: string } | null;
  notes: { message?: string }[];
  gates: { message?: string }[];
  candidates: ConsultOption[];
  blocked: ConsultOption[];
  needs_information: ConsultOption[];
  not_offered: ConsultOption[];
  kb: { version: string; notice: string };
  ranking_note: string;
  disclaimer: string;
  creates_prescription: boolean;
};
export type ConsultRun = {
  id: number;
  run_no: number;
  consultation_id: number;
  code: string;
  outcome: string;
  result: ConsultResult;
  decisions: { group: string; decision: "select" | "reject"; reason?: string | null; name?: string }[];
  current: boolean;
  policy: string[];
  next_step: string;
};
export type ConsultAssessment = Record<string, number | boolean | string>;

/** MedGemma's reading of a picture (an X-ray, or a photo OCR could not read); kept in structured_data_json.image_reading. */
export type ImageReading = {
  kind: "xray" | "transcribe";
  status: "queued" | "reading" | "ready" | "rejected" | "failed" | "unavailable";
  label: string;
  advisory: string;
  text?: string;
  reason?: string;
};

/** Part C: diagnoses a doctor wrote and tests a doctor suggested. */
export type RichDoc = { type: "doc"; content: Array<Record<string, unknown>> };
export type Severity = "mild" | "moderate" | "severe";
export type TestUrgency = "routine" | "soon" | "urgent";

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
  prescription_ids: number[];
  edited_by_id?: number | null;
  change_note?: string | null;
  created_at?: string;
};

export type DiagnosisMedicine = {
  id: number;
  doctor_name: string;
  status: string;
  created_at: string;
  items: Array<{ medicine: string; generic: string | null; how_to_take: string; duration: string | null; instructions: string | null }>;
};

export type DoctorDiagnosis = {
  id: number;
  patient_id: number;
  doctor_id: number | null;
  doctor_name: string;
  status: "draft" | "published" | "resolved";
  mine: boolean;
  version: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  resolved_at: string | null;
  current: DiagnosisVersion;
  medicines: DiagnosisMedicine[];
  versions?: DiagnosisVersion[];
};

export type DiagnosisInput = {
  title: string;
  icd_code: string | null;
  severity: Severity;
  patient_summary: string;
  notes_doc: RichDoc;
  symptoms: string[];
  advice: string | null;
  follow_up_date: string | null;
  prescription_ids: number[];
  change_note?: string | null;
  publish: boolean;
};

export type PatientDiagnosis = {
  id: number;
  doctor_id: number | null;
  doctor_name: string;
  status: "published" | "resolved";
  is_new: boolean;
  version: number;
  published_at: string | null;
  resolved_at: string | null;
  updated_at: string;
  current: DiagnosisVersion;
  medicines: DiagnosisMedicine[];
  note: string;
};

export type TestOrderItem = {
  id: number;
  patient_id: number;
  doctor_id: number | null;
  doctor_name: string;
  diagnosis_id: number | null;
  name: string;
  reason: string;
  urgency: TestUrgency;
  prep: string | null;
  due_date: string | null;
  status: "suggested" | "done" | "cancelled";
  done_at: string | null;
  report: { id: number; title: string } | null;
  is_new: boolean;
  created_at: string;
  mine?: boolean;
};

export type TestInput = {
  name: string;
  reason: string;
  urgency: TestUrgency;
  prep: string | null;
  due_date: string | null;
  diagnosis_id: number | null;
};

export type TestCatalogue = { items: Array<{ name: string; prep: string }>; note: string };
export type CareSummary = { new_diagnoses: number; tests_to_do: number };

/* Visit streaks and scores (backend/services/gamification). */
export type StreakLevel = { level: number; floor: number; next: number | null; to_next: number | null; progress: number; name?: string };
export type StreakDay = { date: string; label: string; kept: boolean; today: boolean };
export type StreakBadge = { id: string; name: string; earned: boolean; earned_at: string | null };

export type Award = {
  points_awarded: number;
  events: { type: string; points: number }[];
  score: number;
  level: StreakLevel;
  level_up: boolean;
  new_badges: string[];
  streak?: { current: number; best: number; freezes: number };
  milestone?: boolean;
  reward?: { kind: "points" | "freeze"; points: number };
  morning?: boolean;
  on_time?: boolean;
  full_day?: boolean;
  clinic_streak?: number;
  patients_seen?: number;
};

export type StreakNextVisit = {
  id: number;
  doctor_id: number | null;
  doctor_name: string;
  date: string;
  mode: string;
  reason: string | null;
  checked_in: boolean;
  can_check_in: boolean;
  check_in_opens: string;
  check_in_closes: string;
  points: number;
  morning: boolean;
  seconds_until: number;
};

export type PatientStreaks =
  | { available: false }
  | {
      available: true;
      score: number;
      level: StreakLevel;
      streak: { current: number; best: number; freezes: number };
      week: StreakDay[];
      next_visit: StreakNextVisit | null;
      book_with: { doctor_id: number; doctor_name: string } | null;
      badges: StreakBadge[];
      how_it_works: {
        book: number;
        check_in: number;
        morning_extra: number;
        milestones: number[];
        milestone_bonus: number;
        reward_points: number;
        freeze_every: number;
        check_in_window: string;
      };
    };

export type QueueItem = {
  id: number;
  date: string;
  patient_id: number;
  patient_first_name: string;
  reason: string | null;
  mode: string;
  state: "waiting" | "in_progress" | "done" | "no_show";
  started_at: string | null;
  can_start: boolean;
  start_points: number;
};

export type DoctorStreaks =
  | { available: false }
  | {
      available: true;
      score: number;
      level: StreakLevel & { name: string };
      next_level_name: string | null;
      level_names: string[];
      clinic_streak: { current: number; best: number };
      patients_seen: number;
      day: { total: number; seen: number; to_go: number };
      queue: QueueItem[];
      week: StreakDay[];
      badges: StreakBadge[];
      leaderboard: { opted_in: boolean; rows: { rank: number; name: string; streak: number; points: number; is_me: boolean }[] };
    };

export type PatientStreaksReady = Extract<PatientStreaks, { available: true }>;
export type DoctorStreaksReady = Extract<DoctorStreaks, { available: true }>;
