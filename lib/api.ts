import type {
  CareSummary,
  DiagnosisInput,
  DoctorDiagnosis,
  PatientDiagnosis,
  TestCatalogue,
  TestInput,
  TestOrderItem,
  ConsultAssessment,
  Consultation,
  ConsultationInput,
  ConsultHistory,
  ConsultRun,
  IcdCode,
  Appointment,
  CheckoutResponse,
  Payment,
  AppointmentBookingResponse,
  Award,
  DoctorStreaks,
  PatientStreaks,
  AppointmentDoctor,
  AuthResponse,
  AuthUser,
  ClinicLocation,
  ClinicLocationInput,
  Place,
  MedicineStreak,
  HelpChatAnswer,
  HelpChatTurn,
  DailyVital,
  DepartmentTile,
  DoctorDashboard,
  DoctorOverview,
  DoctorOption,
  ClinicalSummaryRegenerateResult,
  ClinicalSummaryStatus,
  ClinicalSummaryVersion,
  ClinicalSummaryVersionMeta,
  HealthFlags,
  LabelEvidence,
  MedicationCheck,
  MedicineOption,
  PatientPrescription,
  Prescription,
  PrescriptionItemInput,
  MedicalDocument,
  MedicationSchedule,
  MedicineReminder,
  PatientVitals,
  SignupPayload,
  SummaryResponse,
  AccessHistoryRow,
  AdminDoctorRow,
  PmdcStatus,
  AuditLogRow,
  HealthEntry,
  HealthEntryChanges,
  HealthEntryInput,
  HealthOptions,
  BodyMeasurement,
  CycleCalendar,
  CycleDayLog,
  CycleDayLogInput,
  CycleInsights,
  CycleLateChoice,
  CycleDoctorSummary,
  CycleOverview,
  CyclePeriod,
  CycleSettingsInput,
  VitalReading,
  VitalReadingInput,
  VitalsDoctorSummary,
  VitalsKind,
  VitalsOverview,
  VitalsSettings,
  VitalsTrend,
  BodyMeasurementChanges,
  BodyMeasurementInput,
  BodySummary,
  DoctorBodySummary,
  PregnancyState,
  PregnancyStatus,
  SymptomCheck,
  ReportExplanation,
  FileText,
  AskAnswer,
  AskTurn,
  SymptomStats,
  AdminActivity,
  AdminAlert,
  AdminCharts,
  AdminDashboardStats,
  AdminDoctor,
  AdminUser,
  Page,
  PatientHomeVisit,
  HomeVisitChecklist,
  HomeVisitCheck,
  HomeVisitCreate,
  HomeVisitOutcome,
  LegacyHomeVisitRequest,
  DoctorHomeVisit,
  DoctorHomeVisitOffer,
  HomeVisitCancelReason,
  HomeVisitRef,
  HomeVisitSettings,
  HomeVisitSettingsInput,
  ClinicPage,
  HomeVisitSummary,
  PatientProfileInput,
  Availability,
  AvailabilityWindow,
  ConsultationMode,
  DoctorSearch,
  NotificationPage,
  Review,
  SlotsResponse,
  DoctorProfileInput,
  Profile,
} from "@/lib/types";

// All FastAPI calls go through the same-origin proxy (app/api/backend/[...path]),
// which forwards to the server-side SERVER_API_URL. NEXT_PUBLIC_API_URL is no longer used.
const API_BASE_URL = "/api/backend";

/** A failed API call. `status` is the HTTP status, or 0 when the backend could not be reached. */
export class ApiError extends Error {
  readonly status: number;
  /** For 429 responses: seconds the server asked us to wait (Retry-After), if given. */
  readonly retryAfterSeconds: number | null;

  constructor(message: string, status: number, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isApiError(error: unknown, status?: number): error is ApiError {
  return error instanceof ApiError && (status === undefined || error.status === status);
}

/** Optional ?limit=&offset= for paginated list endpoints (server default 20, max 100). */
export type PageQuery = { limit?: number; offset?: number };

/** Filters for GET /patient/reports, on top of paging. */
export type ReportListQuery = PageQuery & {
  q?: string;
  department?: string;
  validationStatus?: "SAFE" | "CAUTION" | "HIGH_RISK" | "NOT_VALIDATED";
};

function withQuery(path: string, values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

function withPage(path: string, page: PageQuery = {}) {
  return withQuery(path, { limit: page.limit, offset: page.offset });
}

type RequestOptions = RequestInit;

function formatApiDetail(detail: unknown) {
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return JSON.stringify(item);
      })
      .join(" ");
  }
  if (detail && typeof detail === "object") {
    // A structured detail (e.g. {message, alerts}) is shown by its message.
    if ("message" in detail && typeof (detail as { message: unknown }).message === "string") {
      return (detail as { message: string }).message;
    }
    return JSON.stringify(detail);
  }
  return "Request failed.";
}

// The session is an HttpOnly cookie the browser sends by itself (same origin); no token is ever
// held or sent from JavaScript. The Next.js server adds it to the call it forwards to FastAPI.
async function apiRequest<T>(path: string, options: RequestOptions = {}, base = API_BASE_URL): Promise<T> {
  const init = options;
  const headers = new Headers(init.headers);
  const isFormData = init.body instanceof FormData;

  if (!isFormData && init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${base}${path}`, { ...init, headers });
  } catch (error) {
    const detail = error instanceof Error ? ` (${error.message})` : "";
    if (init.signal?.aborted) {
      throw error;
    }
    throw new ApiError(`Unable to reach the backend API. Make sure the FastAPI server is running.${detail}`, 0);
  }

  const contentType = response.headers.get("Content-Type") ?? "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const detail =
      typeof data === "object" && data && "detail" in data
        ? formatApiDetail((data as { detail: unknown }).detail)
        : typeof data === "object" && data && "message" in data
          ? formatApiDetail((data as { message: unknown }).message)
          : "Request failed.";
    const retryAfter = Number(response.headers.get("Retry-After"));
    throw new ApiError(detail, response.status, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
  }

  return data as T;
}

export const api = {
  // Sign-in and sign-up go to the Next.js auth routes (app/api/auth): they put the tokens into HttpOnly
  // cookies and return only the user.
  signupAccount(payload: SignupPayload) {
    return apiRequest<AuthResponse>("/signup", { method: "POST", body: JSON.stringify(payload) }, "/api/auth");
  },
  login(payload: { email: string; password: string }) {
    return apiRequest<AuthResponse>("/login", { method: "POST", body: JSON.stringify(payload) }, "/api/auth");
  },
  logout() {
    return apiRequest<{ message: string }>("/logout", { method: "POST" }, "/api/auth");
  },
  me(init?: { signal?: AbortSignal }) {
    return apiRequest<AuthUser>("/api/auth/me", { signal: init?.signal });
  },
  healthOptions() {
    return apiRequest<HealthOptions>("/health-record/options");
  },
  /** Weight and height history of the signed-in patient (newest first), paged. */
  bodyHistory(page: PageQuery = {}) {
    return apiRequest<Page<BodyMeasurement>>(withPage("/patient/body-measurements", page));
  },
  bodySummary() {
    return apiRequest<BodySummary>("/patient/body-measurements/summary");
  },
  addBodyMeasurement(input: BodyMeasurementInput) {
    return apiRequest<BodyMeasurement>("/patient/body-measurements", { method: "POST", body: JSON.stringify(input) });
  },
  changeBodyMeasurement(id: number, changes: BodyMeasurementChanges) {
    return apiRequest<BodyMeasurement>(`/patient/body-measurements/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
  },
  removeBodyMeasurement(id: number) {
    return apiRequest<{ message: string }>(`/patient/body-measurements/${id}`, { method: "DELETE" });
  },
  setPregnancyStatus(status: PregnancyStatus) {
    return apiRequest<PregnancyState>("/patient/pregnancy-status", { method: "PUT", body: JSON.stringify({ status }) });
  },
  /** Doctor routes: an active access grant for the patient is required (403 otherwise). */
  patientBodyHistory(patientId: number, page: PageQuery = {}) {
    return apiRequest<Page<BodyMeasurement>>(withPage(`/doctor/patients/${patientId}/body-measurements`, page));
  },
  patientBodySummary(patientId: number) {
    return apiRequest<DoctorBodySummary>(`/doctor/patients/${patientId}/body-measurements/summary`);
  },
  addPatientBodyMeasurement(patientId: number, input: BodyMeasurementInput) {
    return apiRequest<BodyMeasurement>(`/doctor/patients/${patientId}/body-measurements`, { method: "POST", body: JSON.stringify(input) });
  },
  changePatientBodyMeasurement(patientId: number, id: number, changes: BodyMeasurementChanges) {
    return apiRequest<BodyMeasurement>(`/doctor/patients/${patientId}/body-measurements/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
  },
  removePatientBodyMeasurement(patientId: number, id: number) {
    return apiRequest<{ message: string }>(`/doctor/patients/${patientId}/body-measurements/${id}`, { method: "DELETE" });
  },
  setPatientPregnancyStatus(patientId: number, status: PregnancyStatus) {
    return apiRequest<PregnancyState>(`/doctor/patients/${patientId}/pregnancy-status`, { method: "PUT", body: JSON.stringify({ status }) });
  },
  /** Health tracker: blood pressure, blood sugar, weight and BMI (weight and height are entered as body measurements). */
  vitalsOverview() {
    return apiRequest<VitalsOverview>("/patient/vitals-tracker/overview");
  },
  vitalsTrend(kind: VitalsKind, days: 7 | 30 | 90) {
    return apiRequest<VitalsTrend>(`/patient/vitals-tracker/trend?kind=${kind}&days=${days}`);
  },
  saveVitalsSettings(input: VitalsSettings) {
    return apiRequest<VitalsOverview>("/patient/vitals-tracker/settings", { method: "PUT", body: JSON.stringify(input) });
  },
  vitalReadings(kind: "bp" | "sugar", page: PageQuery = {}) {
    return apiRequest<Page<VitalReading>>(withQuery(`/patient/vitals-tracker/readings`, { kind, limit: page.limit, offset: page.offset }));
  },
  addVitalReading(input: VitalReadingInput) {
    return apiRequest<VitalReading>("/patient/vitals-tracker/readings", { method: "POST", body: JSON.stringify(input) });
  },
  removeVitalReading(id: number) {
    return apiRequest<{ message: string }>(`/patient/vitals-tracker/readings/${id}`, { method: "DELETE" });
  },
  deleteAllVitalsData() {
    return apiRequest<{ message: string }>("/patient/vitals-tracker/data", { method: "DELETE" });
  },
  /** Consultation decision support (doctor with an active grant). Nothing here creates a prescription. */
  consultHistory(patientId: number) {
    return apiRequest<ConsultHistory>(`/doctor/patients/${patientId}/consult/history`);
  },
  startConsultation(patientId: number, input: ConsultationInput) {
    return apiRequest<Consultation>(`/doctor/patients/${patientId}/consultations`, { method: "POST", body: JSON.stringify(input) });
  },
  updateConsultation(patientId: number, id: number, input: ConsultationInput) {
    return apiRequest<Consultation>(`/doctor/patients/${patientId}/consultations/${id}`, { method: "PUT", body: JSON.stringify(input) });
  },
  decideDiagnosis(patientId: number, id: number, diagnosisId: number, action: "confirm" | "reject") {
    return apiRequest<Consultation>(`/doctor/patients/${patientId}/consultations/${id}/diagnoses/${diagnosisId}/${action}`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },
  addDiagnosis(patientId: number, id: number, code: string) {
    return apiRequest<Consultation>(`/doctor/patients/${patientId}/consultations/${id}/diagnoses`, { method: "POST", body: JSON.stringify({ code }) });
  },
  /** Part C: diagnoses and suggested tests. */
  doctorDiagnoses(patientId: number) {
    return apiRequest<Page<DoctorDiagnosis>>(withQuery(`/doctor/patients/${patientId}/diagnoses`, { limit: 50 }));
  },
  doctorDiagnosis(patientId: number, id: number) {
    return apiRequest<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses/${id}`);
  },
  writeDiagnosis(patientId: number, input: DiagnosisInput) {
    return apiRequest<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses`, { method: "POST", body: JSON.stringify(input) });
  },
  editDiagnosis(patientId: number, id: number, input: DiagnosisInput) {
    return apiRequest<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses/${id}`, { method: "PUT", body: JSON.stringify(input) });
  },
  publishDiagnosis(patientId: number, id: number) {
    return apiRequest<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses/${id}/publish`, { method: "POST" });
  },
  resolveDiagnosis(patientId: number, id: number) {
    return apiRequest<DoctorDiagnosis>(`/doctor/patients/${patientId}/diagnoses/${id}/resolve`, { method: "POST" });
  },
  doctorTests(patientId: number) {
    return apiRequest<Page<TestOrderItem>>(withQuery(`/doctor/patients/${patientId}/tests`, { limit: 100 }));
  },
  suggestTests(patientId: number, tests: TestInput[]) {
    return apiRequest<{ items: TestOrderItem[] }>(`/doctor/patients/${patientId}/tests`, { method: "POST", body: JSON.stringify({ tests }) });
  },
  cancelTest(patientId: number, id: number) {
    return apiRequest<TestOrderItem>(`/doctor/patients/${patientId}/tests/${id}/cancel`, { method: "POST" });
  },
  testCatalogue() {
    return apiRequest<TestCatalogue>("/doctor/test-catalogue");
  },
  careSummary() {
    return apiRequest<CareSummary>("/patient/care-summary");
  },
  myDiagnoses() {
    return apiRequest<Page<PatientDiagnosis>>(withQuery("/patient/diagnoses", { limit: 50 }));
  },
  myDiagnosis(id: number) {
    return apiRequest<PatientDiagnosis>(`/patient/diagnoses/${id}`);
  },
  myTests() {
    return apiRequest<Page<TestOrderItem>>(withQuery("/patient/tests", { limit: 100 }));
  },
  markTestsSeen() {
    return apiRequest<{ ok: boolean }>("/patient/tests/seen", { method: "POST" });
  },
  markTestDone(id: number) {
    return apiRequest<TestOrderItem>(`/patient/tests/${id}/done`, { method: "POST" });
  },
  attachTestResult(id: number, reportId: number) {
    return apiRequest<TestOrderItem>(`/patient/tests/${id}/result`, { method: "POST", body: JSON.stringify({ report_id: reportId }) });
  },
  searchIcd10(query: string, signal?: AbortSignal) {
    return apiRequest<{ items: IcdCode[]; note: string }>(`/doctor/icd10/search?q=${encodeURIComponent(query)}`, { signal });
  },
  runMedicineOptions(patientId: number, id: number, diagnosisId: number, assessment: ConsultAssessment) {
    return apiRequest<ConsultRun>(`/doctor/patients/${patientId}/consultations/${id}/candidates`, {
      method: "POST",
      body: JSON.stringify({ diagnosis_id: diagnosisId, assessment }),
    });
  },
  decideMedicineOption(patientId: number, id: number, runId: number, body: { group: string; decision: "select" | "reject"; reason?: string; confirmed: string[] }) {
    return apiRequest<ConsultRun>(`/doctor/patients/${patientId}/consultations/${id}/candidates/${runId}/decision`, {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  patientVitalsSummary(patientId: number) {
    return apiRequest<VitalsDoctorSummary>(`/doctor/patients/${patientId}/vitals-summary`);
  },
  /** Cycle tracking (female patients only; anyone else gets available: false from the overview and 403 elsewhere). */
  cycleOverview() {
    return apiRequest<CycleOverview>("/patient/cycle/overview");
  },
  saveCycleSettings(input: CycleSettingsInput) {
    return apiRequest<CycleOverview>("/patient/cycle/settings", { method: "PUT", body: JSON.stringify(input) });
  },
  startPeriodToday() {
    return apiRequest<CycleOverview>("/patient/cycle/periods/start", { method: "POST" });
  },
  endPeriodToday() {
    return apiRequest<CycleOverview>("/patient/cycle/periods/end", { method: "POST" });
  },
  cyclePeriods(page: PageQuery = {}) {
    return apiRequest<Page<CyclePeriod>>(withPage("/patient/cycle/periods", page));
  },
  addCyclePeriod(input: { start_date: string; end_date?: string | null; gap_flag?: string | null }) {
    return apiRequest<CyclePeriod>("/patient/cycle/periods", { method: "POST", body: JSON.stringify(input) });
  },
  changeCyclePeriod(id: number, input: { start_date: string; end_date?: string | null }) {
    return apiRequest<CyclePeriod>(`/patient/cycle/periods/${id}`, { method: "PATCH", body: JSON.stringify(input) });
  },
  removeCyclePeriod(id: number) {
    return apiRequest<{ message: string }>(`/patient/cycle/periods/${id}`, { method: "DELETE" });
  },
  cycleCalendar(month: string) {
    return apiRequest<CycleCalendar>(`/patient/cycle/calendar?month=${encodeURIComponent(month)}`);
  },
  cycleLog(day: string) {
    return apiRequest<CycleDayLog | null>(`/patient/cycle/logs/${day}`);
  },
  saveCycleLog(day: string, input: CycleDayLogInput) {
    return apiRequest<CycleDayLog | null>(`/patient/cycle/logs/${day}`, { method: "PUT", body: JSON.stringify(input) });
  },
  cycleInsights() {
    return apiRequest<CycleInsights>("/patient/cycle/insights");
  },
  cycleLateChoice(choice: CycleLateChoice) {
    return apiRequest<CycleOverview>("/patient/cycle/late-choice", { method: "POST", body: JSON.stringify({ choice }) });
  },
  deleteAllCycleData() {
    return apiRequest<{ message: string }>("/patient/cycle/data", { method: "DELETE" });
  },
  /** A doctor with an active access grant; shared is false unless the patient switched sharing on. */
  patientCycleSummary(patientId: number) {
    return apiRequest<CycleDoctorSummary>(`/doctor/patients/${patientId}/cycle-summary`);
  },
  healthRecord() {
    return apiRequest<HealthEntry[]>("/patient/health-record");
  },
  addHealthEntry(entry: HealthEntryInput) {
    return apiRequest<HealthEntry>("/patient/health-record", { method: "POST", body: JSON.stringify(entry) });
  },
  changeHealthEntry(id: number, changes: HealthEntryChanges) {
    return apiRequest<HealthEntry>(`/patient/health-record/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
  },
  removeHealthEntry(id: number) {
    return apiRequest<{ message: string }>(`/patient/health-record/${id}`, { method: "DELETE" });
  },
  patientHealthRecord(patientId: number) {
    return apiRequest<HealthEntry[]>(`/doctor/patients/${patientId}/health-record`);
  },
  addPatientHealthEntry(patientId: number, entry: HealthEntryInput) {
    return apiRequest<HealthEntry>(`/doctor/patients/${patientId}/health-record`, { method: "POST", body: JSON.stringify(entry) });
  },
  changePatientHealthEntry(patientId: number, id: number, changes: HealthEntryChanges) {
    return apiRequest<HealthEntry>(`/doctor/patients/${patientId}/health-record/${id}`, { method: "PATCH", body: JSON.stringify(changes) });
  },
  accessHistory(page?: PageQuery) {
    return apiRequest<Page<AccessHistoryRow>>(withPage("/patient/access-history", page));
  },
  adminAuditLog(filters: { action?: string; actor_role?: string; subject?: number }, page: PageQuery = {}) {
    return apiRequest<Page<AuditLogRow>>(withQuery("/api/admin/audit-log", { ...filters, limit: page.limit, offset: page.offset }));
  },
  adminAuditActions() {
    return apiRequest<Record<string, string>>("/api/admin/audit-log/actions");
  },
  reportExplanation(reportId: number, init?: RequestInit) {
    return apiRequest<ReportExplanation>(`/patient/reports/${reportId}/explanation`, init);
  },
  askAboutReport(reportId: number, payload: { question: string; topic?: string | null; history: AskTurn[] }) {
    return apiRequest<AskAnswer>(`/patient/reports/${reportId}/ask`, { method: "POST", body: JSON.stringify(payload) });
  },
  readFileText(file: File) {
    const form = new FormData();
    form.append("file", file);
    return apiRequest<FileText>("/nlp/read-file", { method: "POST", body: form });
  },
  helpChat(payload: { message: string; history: HelpChatTurn[] }) {
    return apiRequest<HelpChatAnswer>("/patient/help-chat", { method: "POST", body: JSON.stringify(payload) });
  },
  uploadAvatar(file: File) {
    const form = new FormData();
    form.append("file", file);
    return apiRequest<AuthUser>("/account/avatar", { method: "POST", body: form });
  },
  removeAvatar() {
    return apiRequest<AuthUser>("/account/avatar", { method: "DELETE" });
  },
  checkSymptoms(text: string) {
    return apiRequest<SymptomCheck>("/symptoms/check", { method: "POST", body: JSON.stringify({ text }) });
  },
  adminSymptomStats() {
    return apiRequest<SymptomStats>("/api/admin/symptom-stats");
  },
  adminCharts(days = 30) {
    return apiRequest<AdminCharts>(`/api/admin/charts?days=${days}`);
  },
  adminAlerts() {
    return apiRequest<AdminAlert[]>("/api/admin/alerts");
  },
  acknowledgeAdminAlert(id: number) {
    return apiRequest<AdminAlert>(`/api/admin/alerts/${id}/acknowledge`, { method: "POST" });
  },
  adminDashboardStats() {
    return apiRequest<AdminDashboardStats>("/api/admin/dashboard-stats");
  },
  adminUsers(page?: PageQuery) {
    return apiRequest<Page<AdminUser>>(withPage("/api/admin/users", page));
  },
  adminDoctors(filters: { approval?: string; pmdc?: string; q?: string }, page: PageQuery = {}) {
    return apiRequest<Page<AdminDoctorRow>>(withQuery("/api/admin/doctors", { ...filters, limit: page.limit, offset: page.offset }));
  },
  /** Asks the PMDC public register about the doctor's number and records the answer. */
  adminCheckPmdc(doctorId: number) {
    return apiRequest<PmdcStatus>(`/api/admin/doctors/${doctorId}/pmdc-check`, { method: "POST" });
  },
  /** The administrator's own decision, with the reason (at least ten characters). */
  adminDecidePmdc(doctorId: number, verified: boolean, note: string) {
    return apiRequest<PmdcStatus>(`/api/admin/doctors/${doctorId}/pmdc-verified`, { method: "PUT", body: JSON.stringify({ verified, note }) });
  },
  adminPendingDoctors() {
    return apiRequest<AdminDoctor[]>("/api/admin/doctors/pending");
  },
  approveAdminDoctor(doctorId: number) {
    return apiRequest<AdminDoctor>(`/api/admin/doctors/${doctorId}/approve`, {
      method: "PATCH",
    });
  },
  rejectAdminDoctor(doctorId: number) {
    return apiRequest<AdminDoctor>(`/api/admin/doctors/${doctorId}/reject`, {
      method: "PATCH",
    });
  },
  adminRecentActivity() {
    return apiRequest<AdminActivity[]>("/api/admin/recent-activity");
  },
  patientDocument(documentId: number) {
    return apiRequest<MedicalDocument>(`/patient/reports/${documentId}`);
  },
  patientDepartmentTiles() {
    return apiRequest<DepartmentTile[]>("/patient/reports/tiles");
  },
  basicVitalsHistory() {
    return apiRequest<PatientVitals[]>("/patient/vitals/basic");
  },
  addBasicVitals(payload: { blood_pressure: string; sugar_level: string }) {
    return apiRequest<PatientVitals>("/patient/vitals/basic", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  patientVitalsToday() {
    return apiRequest<DailyVital | null>("/patient/vitals/today");
  },
  async doctors(): Promise<DoctorOption[]> {
    // Verified doctors only (FastAPI /appointments/doctors), in the workspace's shape.
    const doctors = await apiRequest<AppointmentDoctor[]>("/appointments/doctors");
    return doctors.map((doctor) => ({
      id: doctor.id,
      name: doctor.name,
      specialty: doctor.specialty,
      hospitalName: doctor.location,
      rating: doctor.rating,
      availableToday: doctor.available_today,
      source: doctor.source,
    }));
  },
  reports(query: ReportListQuery = {}, init?: { signal?: AbortSignal }) {
    const path = withQuery("/patient/reports", {
      limit: query.limit,
      offset: query.offset,
      q: query.q?.trim(),
      department: query.department,
      validation_status: query.validationStatus,
    });
    return apiRequest<Page<MedicalDocument>>(path, { signal: init?.signal });
  },
  uploadReport(formData: FormData) {
    return apiRequest<MedicalDocument>("/patient/reports/upload", {
      method: "POST",
      body: formData,
    });
  },
  medicines() {
    return apiRequest<MedicationSchedule[]>("/patient/medications");
  },
  createMedicineSchedule(
    payload: {
      medicineName: string;
      dosage: string;
      instructions?: string | null;
      startDate: string;
      endDate?: string | null;
    },
  ) {
    return apiRequest<MedicationSchedule>("/patient/medications", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  issueDashboardOtp() {
    return apiRequest<{ message: string; otp: { code: string; expiresAt: string } }>("/patient/dashboard-otp", {
      method: "POST",
    });
  },
  doctorOverview() {
    return apiRequest<DoctorOverview>("/doctor/overview");
  },
  unlockPatientDashboard(patientAccessOtp: string) {
    return apiRequest<{ message: string; patient: { id: number; name: string; email: string }; expiresAt: string }>(
      "/doctor/access/unlock",
      { method: "POST", body: JSON.stringify({ patientAccessOtp }) },
    );
  },
  endPatientDashboardAccess(patientId: number) {
    return apiRequest<{ message: string }>("/doctor/access/end", {
      method: "POST",
      body: JSON.stringify({ patientId }),
    });
  },
  /** Home visits (Module 6): the emergency gate runs on the server before anything is saved. */
  homeVisitChecklist() {
    return apiRequest<HomeVisitChecklist>("/home-visits/checklist");
  },
  searchHomeVisitDoctors(check: HomeVisitCheck) {
    return apiRequest<HomeVisitOutcome>("/home-visits/doctors/search", { method: "POST", body: JSON.stringify(check) });
  },
  requestHomeVisit(payload: HomeVisitCreate) {
    return apiRequest<HomeVisitOutcome>("/home-visits/requests", { method: "POST", body: JSON.stringify(payload) });
  },
  /** Real clinics and doctors near a place (public Google Maps listings, unverified, not on Nora). Read-only. */
  clinicsNear(place: { latitude: number; longitude: number }, query: PageQuery & { specialty?: string } = {}) {
    return apiRequest<ClinicPage>(
      withQuery("/home-visits/clinics", {
        latitude: place.latitude,
        longitude: place.longitude,
        specialty: query.specialty,
        limit: query.limit,
        offset: query.offset,
      }),
    );
  },
  myHomeVisits(page: PageQuery = {}) {
    return apiRequest<Page<PatientHomeVisit>>(withPage("/home-visits", page));
  },
  cancelHomeVisit(id: number) {
    return apiRequest<PatientHomeVisit>(`/home-visits/${id}/cancel`, { method: "POST", body: "{}" });
  },
  homeVisitSettings() {
    return apiRequest<HomeVisitSettings>("/home-visits/doctor/settings");
  },
  saveHomeVisitSettings(input: HomeVisitSettingsInput) {
    return apiRequest<HomeVisitSettings>("/home-visits/doctor/settings", { method: "PUT", body: JSON.stringify(input) });
  },
  doctorHomeVisitOffers() {
    return apiRequest<DoctorHomeVisitOffer[]>("/home-visits/doctor/offers");
  },
  doctorHomeVisits(page: PageQuery = {}) {
    return apiRequest<Page<DoctorHomeVisit>>(withPage("/home-visits/doctor/visits", page));
  },
  acceptHomeVisit(id: number) {
    return apiRequest<DoctorHomeVisit>(`/home-visits/${id}/accept`, { method: "POST", body: "{}" });
  },
  declineHomeVisit(id: number) {
    return apiRequest<HomeVisitRef>(`/home-visits/${id}/decline`, { method: "POST", body: "{}" });
  },
  homeVisitEnRoute(id: number, etaMinutes: number | null) {
    return apiRequest<DoctorHomeVisit>(`/home-visits/${id}/en-route`, { method: "POST", body: JSON.stringify({ eta_minutes: etaMinutes }) });
  },
  homeVisitArrived(id: number) {
    return apiRequest<DoctorHomeVisit>(`/home-visits/${id}/arrived`, { method: "POST", body: "{}" });
  },
  homeVisitComplete(id: number) {
    return apiRequest<DoctorHomeVisit>(`/home-visits/${id}/complete`, { method: "POST", body: "{}" });
  },
  closeHomeVisit(id: number, summary: HomeVisitSummary) {
    return apiRequest<DoctorHomeVisit>(`/home-visits/${id}/close`, { method: "POST", body: JSON.stringify(summary) });
  },
  /** Before arriving the request goes back to matching; after arriving it ends. Returns no patient details. */
  doctorCancelHomeVisit(id: number, reason: HomeVisitCancelReason) {
    return apiRequest<HomeVisitRef>(`/home-visits/${id}/doctor-cancel`, { method: "POST", body: JSON.stringify({ reason }) });
  },
  escalateHomeVisit(id: number) {
    return apiRequest<HomeVisitRef>(`/home-visits/${id}/escalate`, { method: "POST", body: "{}" });
  },
  legacyHomeVisits() {
    return apiRequest<LegacyHomeVisitRequest[]>("/home-visits/legacy");
  },
  summarizeText(text: string) {
    return apiRequest<SummaryResponse>("/nlp/summarize", {
      method: "POST",
      body: JSON.stringify({ text, category: "medical-report" }),
    });
  },
  summarizeSavedReports() {
    return apiRequest<SummaryResponse>("/nlp/summarize/saved-reports", { method: "POST" });
  },
  payments(page?: PageQuery) {
    return apiRequest<Page<Payment>>(withPage("/payments", page));
  },
  /** Opens Stripe Checkout for the patient's appointment, at the doctor's fee (set on the server). */
  startCheckout(appointmentId: number) {
    return apiRequest<CheckoutResponse>("/payments/checkout", {
      method: "POST",
      body: JSON.stringify({ appointment_id: appointmentId }),
    });
  },
  payment(id: number) {
    return apiRequest<Payment>(`/payments/${id}`);
  },
  paymentForSession(sessionId: string) {
    return apiRequest<Payment>(`/payments/session/${encodeURIComponent(sessionId)}`);
  },
  profile() {
    return apiRequest<Profile>("/profile");
  },
  /** Starts a password reset: the same answer whether or not the address has an account. */
  forgotPassword(email: string) {
    return apiRequest<{ message: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
  },
  resetPassword(payload: { email: string; code: string; new_password: string; confirm_password: string }) {
    return apiRequest<{ message: string }>("/auth/reset-password", { method: "POST", body: JSON.stringify(payload) });
  },
  verifyEmail(token: string) {
    return apiRequest<{ message: string }>("/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) });
  },
  /** Signed in: change the password (the current one is asked for again). Ends every session. */
  changePassword(payload: { current_password: string; new_password: string; confirm_password: string }) {
    return apiRequest<{ message: string }>("/account/change-password", { method: "POST", body: JSON.stringify(payload) });
  },
  /** Signed in: ask to change the sign-in email. A link goes to the new address; the old one works until it is used. */
  changeEmail(payload: { current_password: string; new_email: string }) {
    return apiRequest<{ message: string }>("/account/change-email", { method: "POST", body: JSON.stringify(payload) });
  },
  /** The link in the email sent to the new address. */
  confirmEmailChange(token: string) {
    return apiRequest<{ message: string }>("/auth/confirm-email-change", { method: "POST", body: JSON.stringify({ token }) });
  },
  /** Switch the account off; signing in again within 30 days brings it back. */
  deactivateAccount(password: string) {
    return apiRequest<{ message: string }>("/account/deactivate", { method: "POST", body: JSON.stringify({ password }) });
  },
  /** Delete the account: the identity and everything the person owns go. */
  deleteAccount(payload: { password: string; confirm: string }) {
    return apiRequest<{ message: string }>("/account/delete", { method: "POST", body: JSON.stringify(payload) });
  },
  resendVerification() {
    return apiRequest<{ message: string }>("/auth/resend-verification", { method: "POST" });
  },
  updateAccount(payload: { full_name: string; phone: string; email_reminders?: boolean }) {
    return apiRequest<Profile>("/profile/account", { method: "PATCH", body: JSON.stringify(payload) });
  },
  updatePatientProfile(payload: PatientProfileInput) {
    return apiRequest<Profile>("/patient/profile", { method: "PUT", body: JSON.stringify(payload) });
  },
  updateDoctorProfile(payload: DoctorProfileInput) {
    return apiRequest<Profile>("/doctor/profile", { method: "PUT", body: JSON.stringify(payload) });
  },
  createReminder(
    payload: {
      medicationId: number;
      reminderTime: string;
      frequency: string;
    },
  ) {
    return apiRequest<MedicineReminder>("/patient/medicine-reminders", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  remindersToday() {
    return apiRequest<MedicineReminder[]>("/patient/medicine-reminders/today");
  },
  medicineStreak(init?: RequestInit) {
    return apiRequest<MedicineStreak>("/patient/medicine-reminders/streak", init);
  },
  markReminderTaken(reminderId: number) {
    return apiRequest<MedicineReminder>(`/patient/medicine-reminders/${reminderId}/mark-taken`, {
      method: "PATCH",
    });
  },
  skipReminder(reminderId: number) {
    return apiRequest<MedicineReminder>(`/patient/medicine-reminders/${reminderId}/skip`, {
      method: "PATCH",
    });
  },

  updateDocument(documentId: number, payload: { title?: string; department?: string; extracted_text?: string; formatted_text?: string }) {
    return apiRequest<MedicalDocument>(`/patient/reports/${documentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  regenerateDocumentOcr(documentId: number) {
    return apiRequest<MedicalDocument>(`/patient/reports/${documentId}/regenerate-ocr`, {
      method: "POST",
    });
  },
  deleteDocument(documentId: number) {
    return apiRequest<{ message: string }>(`/patient/reports/${documentId}`, {
      method: "DELETE",
    });
  },
  /** A patient's clinical summary for the doctor (active access grant required). */
  clinicalSummary(patientId: number, init?: { signal?: AbortSignal }) {
    return apiRequest<ClinicalSummaryStatus>(`/doctor/patients/${patientId}/clinical-summary`, { signal: init?.signal });
  },
  regenerateClinicalSummary(patientId: number, init?: { signal?: AbortSignal }) {
    return apiRequest<ClinicalSummaryRegenerateResult>(`/doctor/patients/${patientId}/clinical-summary/regenerate`, {
      method: "POST",
      signal: init?.signal,
    });
  },
  clinicalSummaryVersions(patientId: number, query: { limit?: number; offset?: number } = {}) {
    return apiRequest<Page<ClinicalSummaryVersionMeta>>(
      withQuery(`/doctor/patients/${patientId}/clinical-summary/versions`, { limit: query.limit, offset: query.offset }),
    );
  },
  clinicalSummaryVersion(patientId: number, version: number) {
    return apiRequest<ClinicalSummaryVersion>(`/doctor/patients/${patientId}/clinical-summary/versions/${version}`);
  },
  /** Medicine names (generic, alias, brand), fuzzy. */
  searchMedicines(query: string, init?: { signal?: AbortSignal }) {
    return apiRequest<MedicineOption[]>(withQuery("/doctor/medicines/search", { q: query }), { signal: init?.signal });
  },
  medicineLabel(generic: string) {
    return apiRequest<LabelEvidence>(`/doctor/medicines/${encodeURIComponent(generic)}/label`);
  },
  medicationCheck(patientId: number, items: PrescriptionItemInput[], init?: { signal?: AbortSignal }) {
    return apiRequest<MedicationCheck>(`/doctor/patients/${patientId}/medication-check`, {
      method: "POST",
      body: JSON.stringify({ items }),
      signal: init?.signal,
    });
  },
  createPrescription(
    patientId: number,
    payload: { items: PrescriptionItemInput[]; overrides: { alert_id: string; justification: string }[]; notes?: string },
  ) {
    return apiRequest<Prescription>(`/doctor/patients/${patientId}/prescriptions`, { method: "POST", body: JSON.stringify(payload) });
  },
  prescriptions(patientId: number) {
    return apiRequest<Page<Prescription>>(withQuery(`/doctor/patients/${patientId}/prescriptions`, { limit: 20 }));
  },
  cancelPrescription(patientId: number, prescriptionId: number) {
    return apiRequest<Prescription>(`/doctor/patients/${patientId}/prescriptions/${prescriptionId}/cancel`, { method: "POST" });
  },
  myPrescriptions() {
    return apiRequest<Page<PatientPrescription>>(withQuery("/patient/prescriptions", { limit: 20 }));
  },
  /** What the fixed rules found in the patient's reports, in everyday words (not AI). */
  healthFlags() {
    return apiRequest<HealthFlags>("/patient/health-flags");
  },
  doctorDashboard() {
    return apiRequest<DoctorDashboard>("/doctor/dashboard");
  },
  appointmentDoctors(search: DoctorSearch = {}, init?: { signal?: AbortSignal }) {
    const path = withQuery("/appointments/doctors", {
      query: search.query?.trim(),
      specialty: search.specialty,
      city: search.city?.trim(),
      mode: search.mode,
      available_today: search.availableToday ? "true" : undefined,
      max_fee: search.maxFee,
      min_rating: search.minRating,
      sort: search.sort,
      pmdc_verified: search.pmdcVerified ? "true" : undefined,
      gender: search.gender,
    });
    return apiRequest<AppointmentDoctor[]>(path, { signal: init?.signal });
  },
  patientStreaks(init?: { signal?: AbortSignal }) {
    return apiRequest<PatientStreaks>("/patient/gamification", { signal: init?.signal });
  },
  checkIn(appointmentId: number) {
    return apiRequest<Award>(`/patient/appointments/${appointmentId}/check-in`, { method: "POST" });
  },
  doctorStreaks(init?: { signal?: AbortSignal }) {
    return apiRequest<DoctorStreaks>("/doctor/gamification", { signal: init?.signal });
  },
  startVisit(appointmentId: number) {
    return apiRequest<Award>(`/doctor/appointments/${appointmentId}/start-visit`, { method: "POST" });
  },
  completeVisit(appointmentId: number) {
    return apiRequest<Award>(`/doctor/appointments/${appointmentId}/complete-visit`, { method: "POST" });
  },
  setLeaderboard(show: boolean) {
    return apiRequest<{ show: boolean }>("/doctor/gamification/leaderboard", { method: "PUT", body: JSON.stringify({ show }) });
  },
  doctorSlots(doctorId: number, days = 7, init?: { signal?: AbortSignal }) {
    return apiRequest<SlotsResponse>(`/appointments/doctors/${doctorId}/slots?days=${days}`, { signal: init?.signal });
  },
  doctorReviews(doctorId: number) {
    return apiRequest<Review[]>(`/appointments/doctors/${doctorId}/reviews?limit=5`);
  },
  bookAppointment(payload: {
    doctorId: number;
    date: string;
    mode: ConsultationMode;
    reason?: string | null;
    notes?: string | null;
    patientAccessOtp?: string | null;
  }) {
    return apiRequest<AppointmentBookingResponse>("/appointments", {
      method: "POST",
      body: JSON.stringify({
        doctor_id: payload.doctorId,
        date: payload.date,
        mode: payload.mode,
        reason: payload.reason || null,
        notes: payload.notes || null,
        patient_access_otp: payload.patientAccessOtp || null,
      }),
    });
  },
  reviewAppointment(appointmentId: number, payload: { rating: number; comment?: string | null }) {
    return apiRequest<Review>(`/appointments/${appointmentId}/review`, {
      method: "POST",
      body: JSON.stringify({ rating: payload.rating, comment: payload.comment || null }),
    });
  },
  availability() {
    return apiRequest<Availability>("/doctor/availability");
  },
  setAvailability(windows: AvailabilityWindow[], appointmentMinutes?: number, gapMinutes?: number) {
    return apiRequest<Availability>("/doctor/availability", {
      method: "PUT",
      body: JSON.stringify({ windows, appointment_minutes: appointmentMinutes, gap_minutes: gapMinutes }),
    });
  },
  searchPlaces(q: string, init?: RequestInit) {
    return apiRequest<Place[]>(`/doctor/places/search?q=${encodeURIComponent(q)}`, init);
  },
  reversePlace(lat: number, lon: number) {
    return apiRequest<Place>(`/doctor/places/reverse?lat=${lat}&lon=${lon}`);
  },
  clinicLocation() {
    return apiRequest<ClinicLocation>("/doctor/clinic-location");
  },
  saveClinicLocation(input: ClinicLocationInput) {
    return apiRequest<ClinicLocation>("/doctor/clinic-location", { method: "PUT", body: JSON.stringify(input) });
  },
  notifications(
    page?: PageQuery,
    init?: { signal?: AbortSignal },
    filters: { unreadOnly?: boolean; category?: string } = {},
  ) {
    const path = withQuery("/notifications", {
      limit: page?.limit,
      offset: page?.offset,
      unread_only: filters.unreadOnly ? "true" : undefined,
      category: filters.category || undefined,
    });
    return apiRequest<NotificationPage>(path, { signal: init?.signal });
  },
  /** The cheap call the bell makes every half minute. */
  unreadNotificationCount() {
    return apiRequest<{ unread: number }>("/notifications/unread-count");
  },
  dismissNotification(id: number) {
    return apiRequest<{ message: string }>(`/notifications/${id}`, { method: "DELETE" });
  },
  markNotificationRead(id: number) {
    return apiRequest<{ message: string }>(`/notifications/${id}/read`, { method: "POST" });
  },
  markAllNotificationsRead() {
    return apiRequest<{ message: string }>("/notifications/read-all", { method: "POST" });
  },
  appointments(page?: PageQuery) {
    return apiRequest<Page<Appointment>>(withPage("/appointments", page));
  },
  updateAppointment(
    appointmentId: number,
    payload: {
      date?: string;
      status?: string;
      notes?: string | null;
      /** Doctor only, online appointments only; "" clears it. */
      meeting_url?: string | null;
    },
  ) {
    return apiRequest<Appointment>(`/appointments/${appointmentId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  uploadUrl(path: string) {
    if (path.startsWith("http") || path.startsWith("data:")) {
      return path;
    }
    const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "");
    return `${API_BASE_URL}/${normalized}`;
  },
};
