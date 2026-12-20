import re
from datetime import date, datetime, time
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, EmailStr, Field, TypeAdapter, field_validator, model_validator

from services import clock, cycle_rules, vitals_rules

Role = Literal["patient", "doctor", "admin"]

# `.test` is a reserved top-level domain, so the e-mail validator refuses it everywhere. The demo dataset
# (scripts/demo_dataset.py) uses addresses at this one domain and its three demo logins must be able to sign in, so
# signing in alone accepts them. Signup and every other form still refuse `.test`, and mail is never sent to them.
_DEMO_ADDRESS = re.compile(r"^[a-z0-9._-]{1,64}@demo\.noramedlink\.test$")
_EMAIL = TypeAdapter(EmailStr)


def _sign_in_email(value: object) -> str:
    text = str(value or "").strip().lower()
    return text if _DEMO_ADDRESS.match(text) else str(_EMAIL.validate_python(value))


SignInEmail = Annotated[str, BeforeValidator(_sign_in_email)]


class UserOut(BaseModel):
    id: int
    full_name: str
    # Plain str: emails are validated on the way in. Re-validating stored values on
    # the way out turned an address the validator now rejects into a 500 on /auth/me.
    email: str
    role: Role
    phone: str
    is_email_verified: bool
    is_identity_verified: bool
    verification_status: str
    avatar_url: str | None = None  # relative to the API base; None: no picture (show initials)


class SignupRequest(BaseModel):
    role: Role
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(max_length=128)
    confirm_password: str
    phone: str = Field(min_length=7, max_length=40)
    cnic: str | None = Field(default=None, max_length=20)
    date_of_birth: date | None = None
    gender: str | None = Field(default=None, max_length=30)
    pmdc_number: str | None = Field(default=None, max_length=80)
    specialization: str | None = Field(default=None, max_length=120)
    hospital_name: str | None = Field(default=None, max_length=180)
    admin_invite_code: str | None = Field(default=None, max_length=160)

    @field_validator("password")
    @classmethod
    def strong_password(cls, password: str) -> str:
        if len(password) < 8:
            raise ValueError("Weak password. Password must be at least 8 characters.")
        return password

    @field_validator("confirm_password")
    @classmethod
    def signup_passwords_match(cls, confirm_password: str, info):
        if info.data.get("password") != confirm_password:
            raise ValueError("Password and confirm password must match.")
        return confirm_password


class LoginRequest(BaseModel):
    email: SignInEmail
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str  # the Next.js server keeps both in HttpOnly cookies; browsers never see them
    token_type: str = "bearer"
    user: UserOut


class MessageOut(BaseModel):
    message: str


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=200)


class VitalsOut(BaseModel):
    id: int
    user_id: int
    blood_pressure: str
    sugar_level: str
    created_at: datetime


class BasicVitalsCreate(BaseModel):
    """Blood pressure and sugar as free text (the /dashboard vitals form)."""

    blood_pressure: str = Field(min_length=1, max_length=80)
    sugar_level: str = Field(min_length=1, max_length=80)


class MedicationScheduleCreate(BaseModel):
    """Accepts the camelCase names the workspace sends."""

    model_config = {"populate_by_name": True}

    medicine_name: str = Field(min_length=1, max_length=160, alias="medicineName")
    dosage: str = Field(min_length=1, max_length=120)
    instructions: str | None = None
    start_date: date = Field(alias="startDate")
    end_date: date | None = Field(default=None, alias="endDate")


class MedicationScheduleOut(BaseModel):
    id: int
    patient_id: int
    medicine_name: str
    dosage: str
    instructions: str | None
    start_date: date | None
    end_date: date | None
    status: str
    created_at: datetime


class MedicineReminderCreate(BaseModel):
    """Accepts the camelCase names the workspace sends."""

    model_config = {"populate_by_name": True}

    medication_id: int = Field(alias="medicationId", gt=0)
    reminder_time: datetime = Field(alias="reminderTime")
    frequency: str = Field(min_length=1, max_length=120)


class MedicineReminderOut(BaseModel):
    id: int
    medication_id: int
    patient_id: int
    reminder_time: datetime
    frequency: str
    status: str
    taken_at: datetime | None
    skipped_at: datetime | None
    created_at: datetime
    updated_at: datetime
    medication: MedicationScheduleOut | None = None


class DailyVitalOut(BaseModel):
    """Latest vitals. Values that were not recorded are null, never estimated."""

    id: int
    patient_id: int
    blood_pressure_systolic: int
    blood_pressure_diastolic: int
    heart_rate: int | None
    spo2: int | None
    temperature: float | None
    sugar_level: float | None
    weight: float | None
    recorded_at: datetime
    created_at: datetime


class PatientReportOut(BaseModel):
    id: int
    patient_id: int
    department_id: int | None
    department_name: str
    department_slug: str
    category: str
    title: str
    original_file_name: str
    original_filename: str
    file_url: str
    stored_file_path: str
    # Short-lived signed link for the owning patient (or the embedded data: image).
    file_access_url: str | None = None
    file_type: str
    extracted_text: str | None
    formatted_text: str | None
    structured_data_json: dict[str, Any]
    summary: str | None
    extracted_entities: list[dict[str, Any]] = []
    rule_warnings: list[dict[str, Any]] = []
    validation_status: Literal["SAFE", "CAUTION", "HIGH_RISK"] | str = "SAFE"
    validation_results: dict[str, Any] = {}
    clinical_summary_json: dict[str, Any] = {}
    llm_self_check: dict[str, Any] = {}
    summary_source: str = "rule_based"
    upload_date: datetime
    updated_at: datetime
    ocr_status: str
    ocr_confidence: float | None
    ocr_raw_text: str | None
    ocr_cleaned_text: str | None
    possible_report_type: str | None
    detected_keywords: list[str]
    structured_sections: dict[str, str]
    ai_summary: str | None
    patient_summary: str | None = None
    # Who wrote patient_summary: "gemini", "openai", "groq" or "rule_based" (absent on older reports).
    patient_summary_source: str | None = None
    # Conditions the report mentions, with everyday names (mentioned in the report, not a diagnosis).
    conditions_mentioned: list[dict[str, Any]] = []


class DepartmentTileOut(BaseModel):
    id: int
    name: str
    slug: str
    icon: str | None
    description: str | None
    total_reports: int
    latest_upload_date: datetime | None
    preview_text: str | None
    health_status: str = "No reports"
    risk_level: Literal["None flagged", "Medium", "High", "Unknown"] | str = "Unknown"
    validation_status: Literal["SAFE", "CAUTION", "HIGH_RISK", "NOT_VALIDATED"] | str = "NOT_VALIDATED"


class PatientReportUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=180)
    department: str | None = Field(default=None, max_length=80)
    extracted_text: str | None = None
    formatted_text: str | None = None
    structured_data_json: dict[str, Any] | None = None


class SummarizeRequest(BaseModel):
    text: str = Field(min_length=1)
    category: str | None = None


class FileTextOut(BaseModel):
    """The text read from a picked file (nothing is stored), for the reader to check before summarising."""

    text: str
    truncated: bool
    source: Literal["ocr", "text_layer"]
    confidence: float | None
    uncertain: list[str]  # numbers the OCR was unsure of, shown as "check against the original"
    uncertain_count: int


class SummaryResponse(BaseModel):
    summary: str
    method: Literal["gemini", "openai", "groq", "rule_based"]
    warning: str | None = None
    # From services/report_breakdown.py: values found, rule alerts (deterministic), next steps.
    key_findings: list[str] = Field(default_factory=list)
    risk_indicators: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)


class AppointmentCreate(BaseModel):
    # doctor_id must name a verified, active doctor, and `date` the start of one of that doctor's open
    # slots (GET /appointments/doctors/{id}/slots). The stored name and specialty come from the doctor's record.
    doctor_id: int
    date: datetime
    mode: Literal["in_clinic", "online", "home"] = "in_clinic"
    reason: str | None = Field(default=None, max_length=1000)
    notes: str | None = Field(default=None, max_length=2000)
    patient_access_otp: str | None = Field(default=None, max_length=12)


class AppointmentUpdate(BaseModel):
    date: datetime | None = None
    status: str | None = Field(default=None, max_length=40)
    # Always refused (403): only Stripe's webhook marks an appointment paid (services/payments.py).
    payment_status: str | None = Field(default=None, max_length=40)
    notes: str | None = None
    # The doctor's video-call link for an online appointment: "" or null clears it (services/appointments.py).
    meeting_url: str | None = Field(default=None, max_length=500)


class AppointmentOut(BaseModel):
    id: int
    user_id: int
    doctor_id: int | None
    doctor_name: str
    date: datetime
    duration_minutes: int = 30
    mode: str = "in_clinic"
    status: str
    payment_status: str
    notes: str | None
    specialty: str | None = None
    reason: str | None = None
    # Online appointments: the doctor sees the link at once; the patient only from 15 minutes before the start until
    # the end, and `has_meeting_link` says a link exists either way.
    meeting_url: str | None = None
    has_meeting_link: bool = False
    # The doctor's current fee (whole PKR), what the patient pays online; None: not set.
    consultation_fee: int | None = None
    # Completed visits can be rated once; this says whether that has happened.
    reviewed: bool = False
    created_at: datetime
    updated_at: datetime


class AppointmentBookingResponse(BaseModel):
    message: str
    appointment: AppointmentOut
    dashboard_access_granted: bool = False
    # Points earned for booking (visit-streak game); None when nothing was awarded.
    award: dict[str, Any] | None = None


class AppointmentDoctorOut(BaseModel):
    id: int
    doctor_id: int | None
    name: str
    specialty: str
    location: str
    # Real values only: null / 0 / false mean "none yet", never an estimate.
    rating: float | None = None
    rating_count: int = 0
    available_today: bool = False
    next_available: datetime | None = None  # the first open slot in the next two weeks
    has_schedule: bool = False  # the doctor has published weekly availability
    consultation_fee: int | None = None  # whole PKR, set by the doctor; None: not set
    qualifications: str | None = None
    experience_years: int | None = None
    bio: str | None = None
    city: str | None = None
    languages: list[str] = Field(default_factory=list)
    consultation_modes: list[str] = Field(default_factory=list)  # online, in_clinic, home
    avatar_url: str | None = None  # the doctor's profile picture, when they added one
    pmdc_verified: bool = False  # the number was found ACTIVE on the PMDC register under this name
    pmdc_checked_at: datetime | None = None
    gender: Literal["male", "female"] | None = None
    home_visit_fee: int | None = None  # whole PKR; None: not set
    is_demo: bool = False  # a seeded demo doctor: the PMDC badge is simulated
    source: Literal["registered"] = "registered"


class PaymentOut(BaseModel):
    id: int
    user_id: int
    appointment_id: int | None
    amount: int  # whole units of `currency` (PKR)
    currency: str
    method: str
    purpose: str
    status: str  # PENDING, PAID, FAILED, EXPIRED, REFUND_PENDING, REFUNDED or REFUND_FAILED (older manual records may show other values)
    reference: str
    invoice_number: str | None
    paid_at: datetime | None
    refunded_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class CheckoutRequest(BaseModel):
    appointment_id: int


class CheckoutOut(BaseModel):
    payment: PaymentOut
    checkout_url: str  # Stripe's hosted payment page


class WebhookAck(BaseModel):
    received: bool
    outcome: str


# --- Clinical summary for doctors (ICSE) -------------------------------------------------------

RULE_BASED_NOTE = (
    "Built by fixed rules from the patient's records. Advisory, for physician review; "
    "conditions and allergies are as mentioned in reports, not confirmed diagnoses."
)


AI_WORDED_NOTE = (
    "Key findings: AI-generated wording of the rule-built findings below; advisory, verify with a clinician. "
    "Every flag and severity is set by fixed rules, not by the AI; conditions and allergies are as "
    "mentioned in reports, not confirmed diagnoses."
)


class ClinicalSummaryVersionMeta(BaseModel):
    version: int
    generated_at: datetime
    trigger: str
    source: str
    is_current: bool


class ClinicalSummaryVersionOut(ClinicalSummaryVersionMeta):
    patient_id: int
    summary_text: str
    content: dict[str, Any]
    note: str


class ClinicalSummaryStatusOut(BaseModel):
    patient_id: int
    summary: ClinicalSummaryVersionOut | None
    out_of_date: bool
    pending_change: str | None  # what changed since the current version, when it is out of date


class ClinicalSummaryRegenerateOut(BaseModel):
    summary: ClinicalSummaryVersionOut
    created: bool  # False: nothing had changed, so the current version stands


# --- Patient health flags (fixed rules, everyday words) ----------------------------------------


class HealthFlagReportOut(BaseModel):
    report_id: int
    report_title: str
    upload_date: datetime
    severity: Literal["HIGH_RISK", "CAUTION"]
    messages: list[str]


class HealthFlagConditionOut(BaseModel):
    name: str
    plain: str
    chronic: bool
    report_ids: list[int]


class HealthFlagsOut(BaseModel):
    reports: list[HealthFlagReportOut]
    high_risk_reports: int
    conditions_mentioned: list[HealthFlagConditionOut]


# --- Medication safety and prescribing (MSCIE, Module 4) ------------------------------------------


class PrescriptionItemIn(BaseModel):
    medicine: str = Field(min_length=2, max_length=160)
    dose: str | None = Field(default=None, max_length=60)
    frequency: str | None = Field(default=None, max_length=60)
    duration: str | None = Field(default=None, max_length=60)
    instructions: str | None = Field(default=None, max_length=500)
    # The medicine this one replaces, when the doctor chose a suggested alternative.
    replaced_medicine: str | None = Field(default=None, max_length=160)


class MedicationCheckRequest(BaseModel):
    items: list[PrescriptionItemIn] = Field(min_length=1, max_length=10)


class OverrideIn(BaseModel):
    alert_id: str = Field(min_length=1, max_length=300)
    justification: str = Field(min_length=20, max_length=1000)


class PrescriptionCreate(BaseModel):
    items: list[PrescriptionItemIn] = Field(min_length=1, max_length=10)
    overrides: list[OverrideIn] = Field(default_factory=list, max_length=50)
    notes: str | None = Field(default=None, max_length=1000)


class MedicineSearchOut(BaseModel):
    name: str
    generic: str
    brand: str | None
    classes: list[str]
    match: int


class MedicationCheckOut(BaseModel):
    """Alerts per proposed medicine (with rule, source and patient evidence), ranked alternatives,
    and the patient context the check used. Advisory: the physician decides."""

    context: dict[str, Any]
    items: list[dict[str, Any]]
    worst: str | None
    requires_justification: list[dict[str, Any]]
    note: str


class PrescriptionOut(BaseModel):
    id: int
    patient_id: int
    doctor_id: int | None
    doctor_name: str
    status: str
    notes: str | None
    created_at: datetime
    cancelled_at: datetime | None
    items: list[dict[str, Any]]
    overrides: list[dict[str, Any]]
    alerts_at_confirmation: list[dict[str, Any]]


class PatientPrescriptionOut(BaseModel):
    id: int
    doctor_name: str
    status: str
    created_at: datetime
    items: list[dict[str, Any]]


class LabelEvidenceOut(BaseModel):
    generic: str
    available: bool
    reason: str | None = None
    sections: dict[str, str | None] | None = None
    set_id: str | None = None
    effective_time: str | None = None
    source: str | None = None


# --- profiles (Module 1) ------------------------------------------------------------------------

GENDERS = ("Male", "Female", "Other")
BLOOD_GROUPS = ("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-")
CONSULTATION_MODES = ("online", "in_clinic", "home")


def _clean(value: str | None) -> str | None:
    value = " ".join((value or "").split())
    return value or None


class AccountOut(BaseModel):
    id: int
    full_name: str
    email: str
    phone: str
    role: Role
    created_at: datetime
    email_verified: bool = False
    email_reminders: bool = True  # email 5 minutes before an appointment


class PatientProfileOut(BaseModel):
    date_of_birth: date
    age: int
    gender: str
    cnic_masked: str  # the CNIC is collected at signup and never shown in full again
    city: str | None
    address: str | None
    blood_group: str | None
    emergency_contact_name: str | None
    emergency_contact_phone: str | None
    # The newest weight and height on the body-measurement history (null when none is recorded).
    latest_weight_kg: float | None = None
    latest_weight_date: date | None = None
    latest_height_cm: float | None = None
    latest_height_date: date | None = None
    pregnancy: "PregnancyStateOut | None" = None


class DoctorProfileOut(BaseModel):
    pmdc_number: str
    specialization: str
    verification_status: str
    hospital_name: str
    city: str | None
    qualifications: str | None
    experience_years: int | None
    bio: str | None
    languages: list[str]
    consultation_modes: list[str]
    consultation_fee: int | None
    pmdc_verified: bool = False  # an administrator checks the number against the PMDC register
    pmdc_outcome: str | None = None
    pmdc_checked_at: datetime | None = None
    gender: Literal["male", "female"] | None = None
    home_visit_fee: int | None = None
    is_demo: bool = False


class ActivityOut(BaseModel):
    """What is linked to this profile (Module 1, FE-4): counts only, each opening its own page."""

    reports: int = 0  # patients: uploaded reports
    appointments: int = 0
    prescriptions: int = 0  # patients: confirmed ones received; doctors: confirmed ones written
    payments: int = 0  # patients: payments made; doctors: payments received (paid)


class ProfileOut(BaseModel):
    account: AccountOut
    patient: PatientProfileOut | None = None
    doctor: DoctorProfileOut | None = None
    activity: ActivityOut = Field(default_factory=ActivityOut)


class AccountUpdate(BaseModel):
    full_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=7, max_length=40)
    email_reminders: bool | None = None  # None: leave as it is

    @field_validator("full_name", "phone")
    @classmethod
    def tidy(cls, value: str) -> str:
        return " ".join(value.split())


class PatientProfileUpdate(BaseModel):
    date_of_birth: date
    gender: str
    city: str | None = Field(default=None, max_length=80)
    address: str | None = Field(default=None, max_length=240)
    blood_group: str | None = None
    emergency_contact_name: str | None = Field(default=None, max_length=120)
    emergency_contact_phone: str | None = Field(default=None, max_length=40)

    @field_validator("date_of_birth")
    @classmethod
    def plausible_birth_date(cls, value: date) -> date:
        today = clock.today()
        if value > today or (today.year - value.year) > 120:
            raise ValueError("Enter a real date of birth.")
        return value

    @field_validator("gender")
    @classmethod
    def known_gender(cls, value: str) -> str:
        match = next((g for g in GENDERS if g.lower() == value.strip().lower()), None)
        if match is None:
            raise ValueError("Gender must be Male, Female or Other.")
        return match

    @field_validator("blood_group")
    @classmethod
    def known_blood_group(cls, value: str | None) -> str | None:
        value = _clean(value)
        if value is not None and value.upper() not in BLOOD_GROUPS:
            raise ValueError("Blood group must be A+, A-, B+, B-, AB+, AB-, O+ or O-.")
        return value.upper() if value else None

    @field_validator("city", "address", "emergency_contact_name", "emergency_contact_phone")
    @classmethod
    def tidy_optional(cls, value: str | None) -> str | None:
        return _clean(value)


class DoctorProfileUpdate(BaseModel):
    # Specialization and the PMDC number are verified by an admin, so they are not editable here.
    hospital_name: str = Field(min_length=2, max_length=180)
    city: str | None = Field(default=None, max_length=80)
    qualifications: str | None = Field(default=None, max_length=1000)
    experience_years: int | None = Field(default=None, ge=0, le=70)
    bio: str | None = Field(default=None, max_length=2000)
    languages: list[str] = Field(default_factory=list, max_length=10)
    consultation_modes: list[str] = Field(min_length=1)
    consultation_fee: int | None = Field(default=None, ge=200, le=100_000)  # whole PKR; None: not set
    gender: Literal["male", "female"] | None = None

    @field_validator("hospital_name")
    @classmethod
    def tidy_hospital(cls, value: str) -> str:
        return " ".join(value.split())

    @field_validator("city", "qualifications", "bio")
    @classmethod
    def tidy_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("languages")
    @classmethod
    def tidy_languages(cls, values: list[str]) -> list[str]:
        cleaned = list(dict.fromkeys(v for v in (" ".join(x.split()) for x in values) if v))
        if any(len(v) > 30 for v in cleaned):
            raise ValueError("Each language must be 30 characters or fewer.")
        return cleaned

    @field_validator("consultation_modes")
    @classmethod
    def known_modes(cls, values: list[str]) -> list[str]:
        unknown = [v for v in values if v not in CONSULTATION_MODES]
        if unknown:
            raise ValueError("Consultation modes are online, in_clinic and home.")
        return [m for m in CONSULTATION_MODES if m in values]


# --- availability, slots, reviews, notifications (Module 5) ------------------------------------


class SlotOut(BaseModel):
    start: datetime
    end: datetime
    available: bool


class DaySlotsOut(BaseModel):
    day: date  # a clinic-time calendar day
    slots: list[SlotOut]


class SlotsOut(BaseModel):
    timezone: str  # clinic time zone the days and windows are in
    days: list[DaySlotsOut]


class AvailabilityWindow(BaseModel):
    weekday: int = Field(ge=0, le=6)  # 0 = Monday
    start_time: time
    end_time: time
    slot_minutes: int = 10  # always the doctor's one appointment length; kept so older clients keep working


class AvailabilityIn(BaseModel):
    windows: list[AvailabilityWindow] = Field(max_length=28)
    # The doctor's ONE appointment length and the gap between patients. Left out: the length of the first window is used
    # (older clients), and the gap stays as it is.
    appointment_minutes: int | None = None
    gap_minutes: int | None = None


class AvailabilityOut(BaseModel):
    timezone: str
    slot_choices: list[int]
    gap_choices: list[int]
    appointment_minutes: int
    gap_minutes: int
    windows: list[AvailabilityWindow]


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=500)

    @field_validator("comment")
    @classmethod
    def tidy_comment(cls, value: str | None) -> str | None:
        return _clean(value)


class ReviewOut(BaseModel):
    rating: int
    comment: str | None
    created_at: datetime


class NotificationOut(BaseModel):
    id: int
    kind: str
    title: str
    body: str
    appointment_id: int | None
    category: str  # appointments, payments, records, account or admin
    link: str | None  # a page inside the app that the notification leads to
    read: bool
    read_at: datetime | None = None
    at: datetime  # when it became visible: the reminder time, or when it was created


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    total: int
    limit: int
    offset: int
    unread: int


class UnreadCountOut(BaseModel):
    unread: int


class SymptomCheckIn(BaseModel):
    text: str = Field(min_length=3, max_length=1000)

    @field_validator("text")
    @classmethod
    def not_blank(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 3:
            raise ValueError("Please describe your symptoms in a few words.")
        return value


class SpecialtySuggestionOut(BaseModel):
    specialty: str
    plain: str  # what this kind of doctor looks after, in everyday words
    matched: list[str]  # the words that pointed here; empty for the general fallback
    fallback: bool = False
    doctors: list[AppointmentDoctorOut]  # verified doctors only, best first


class SymptomCheckOut(BaseModel):
    emergency: bool
    emergency_notice: str | None = None  # set exactly when `emergency` is true
    warning_signs: list[str] = Field(default_factory=list)
    suggestions: list[SpecialtySuggestionOut] = Field(default_factory=list)  # always empty on an emergency
    advisory: str


class AdminAlertOut(BaseModel):
    id: int
    kind: str
    severity: str
    title: str
    body: str
    subject_user_id: int | None
    created_at: datetime


class ChartDayOut(BaseModel):
    date: str
    appointments: int
    signups: int


class CityCountOut(BaseModel):
    city: str
    count: int


class AdminChartsOut(BaseModel):
    """Counts only, for the admin charts."""

    days: int
    series: list[ChartDayOut]
    doctorsByCity: list[CityCountOut]
    doctorsByStatus: dict[str, int]
    pmdcVerified: int


class SymptomStatsOut(BaseModel):
    total: int
    emergencies: int
    last_7_days: int
    by_specialty: list[dict[str, int | str]]


HealthKind = Literal["allergy", "diagnosis", "chronic_condition", "family_history"]


class HealthEntryIn(BaseModel):
    kind: HealthKind
    name: str = Field(min_length=2, max_length=160)
    note: str | None = Field(default=None, max_length=500)
    severity: Literal["mild", "moderate", "severe"] | None = None  # allergies only
    since: date | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Please enter a name.")
        return value

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("since")
    @classmethod
    def not_in_future(cls, value: date | None) -> date | None:
        if value is not None and value > clock.today():
            raise ValueError("The date cannot be in the future.")
        return value


class HealthEntryUpdate(BaseModel):
    """Only the fields that are sent change."""

    name: str | None = Field(default=None, min_length=2, max_length=160)
    note: str | None = Field(default=None, max_length=500)
    severity: Literal["mild", "moderate", "severe"] | None = None
    since: date | None = None
    status: Literal["active", "resolved"] | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        return " ".join(value.split()) if value else value

    @field_validator("since")
    @classmethod
    def not_in_future(cls, value: date | None) -> date | None:
        if value is not None and value > clock.today():
            raise ValueError("The date cannot be in the future.")
        return value


class HealthEntryOut(BaseModel):
    id: int
    kind: HealthKind
    name: str
    note: str | None
    severity: str | None
    since: date | None
    status: str  # active or resolved
    added_by_role: str  # patient or doctor
    added_by_name: str | None  # the doctor's name, when a doctor added it
    recognised: bool  # false: saved, but the medication check does not know this word
    created_at: datetime
    updated_at: datetime


class HealthOptionsOut(BaseModel):
    allergies: list[str]
    conditions: list[str]


class AuditLogOut(BaseModel):
    id: int
    action: str
    action_label: str
    actor_id: int | None
    actor_name: str | None
    actor_role: str
    patient_id: int | None
    patient_name: str | None
    target_type: str | None
    target_id: int | None
    detail: str
    created_at: datetime


class AccessHistoryOut(BaseModel):
    """What a patient sees of their own record's access history (no ids, no other patients)."""

    id: int
    action: str
    action_label: str
    actor_name: str | None
    actor_role: str
    detail: str
    created_at: datetime


class PmdcStatusOut(BaseModel):
    """Where a doctor's PMDC verification stands, for the administrator."""

    number: str  # as the doctor entered it
    searchable: str | None  # the form the register searches on (12345-P); None: the number does not fit
    format_ok: bool
    verified: bool
    outcome: str | None  # verified, inactive, name_mismatch, not_found, format_invalid or manual; None: never checked
    message: str
    register_name: str | None  # as the register spells it, so the administrator can compare
    register_status: str | None  # ACTIVE or In Active
    checked_at: datetime | None
    checked_by_name: str | None
    note: str | None  # the reason for a decision by hand
    demo: bool = False  # a seeded demo doctor: nothing was checked on the register
    source: str | None = None  # register, admin or demo seed


class PmdcManualIn(BaseModel):
    verified: bool
    note: str = Field(min_length=10, max_length=300, description="Why (for example: checked on pmdc.pk myself).")

    @field_validator("note")
    @classmethod
    def tidy_note(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 10:
            raise ValueError("Please write a few words on why.")
        return value


class AdminDoctorOut(BaseModel):
    id: int  # the doctor profile id (what the approve, reject and PMDC routes take)
    user_id: int
    full_name: str
    email: str
    phone: str
    specialization: str
    hospital_name: str
    verification_status: str
    created_at: datetime
    pmdc: PmdcStatusOut


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\s*[0-9]{6}\s*$", description="The 6-digit code from the email.")
    new_password: str = Field(max_length=128)
    confirm_password: str

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, password: str) -> str:
        if len(password) < 8:
            raise ValueError("Weak password. Password must be at least 8 characters.")
        return password

    @field_validator("confirm_password")
    @classmethod
    def passwords_match(cls, confirm_password: str, info):
        if info.data.get("new_password") != confirm_password:
            raise ValueError("Password and confirm password must match.")
        return confirm_password


class VerifyEmailIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class ChangePasswordIn(BaseModel):
    """A signed-in person changes their own password: the current one is asked for again."""

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(max_length=128)
    confirm_password: str

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, password: str) -> str:
        if len(password) < 8:
            raise ValueError("Weak password. Password must be at least 8 characters.")
        return password

    @field_validator("confirm_password")
    @classmethod
    def passwords_match(cls, confirm_password: str, info):
        if info.data.get("new_password") != confirm_password:
            raise ValueError("Password and confirm password must match.")
        return confirm_password


class ChangeEmailIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_email: EmailStr


class ConfirmEmailChangeIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)


class CloseAccountIn(BaseModel):
    """Deactivating or deleting one's own account: the password is asked for again."""

    password: str = Field(min_length=1, max_length=128)


class DeleteAccountIn(CloseAccountIn):
    confirm: str = Field(max_length=20, description="The word DELETE, typed by the person.")


class ExplainGaugeOut(BaseModel):
    min: float
    max: float
    low: float | None
    high: float | None
    value: float


class ExplainResultOut(BaseModel):
    key: str
    name: str  # everyday name
    medical_name: str  # as printed on the report
    printed: str | None  # the value as the report prints it
    report_mark: Literal["high", "low"] | None  # the report's own H or L
    what_it_is: str | None
    position: Literal["above", "below", "within", "unknown", "unreadable"]  # against the app's general range
    range_text: str | None
    where: str
    meaning: str | None  # what a higher or lower result can be linked to (never a diagnosis)
    urgent: bool
    urgent_note: str | None
    note: str | None
    gauge: ExplainGaugeOut | None = None


class ExplainAttentionOut(BaseModel):
    text: str
    urgent: bool


class ExplainInsightOut(BaseModel):
    title: str
    text: str


class ExplainConditionOut(BaseModel):
    name: str
    medical_name: str
    chronic: bool
    explain: str | None


class ExplainMedicineOut(BaseModel):
    name: str
    details: str | None
    stopped: bool


class ExplainGlossaryOut(BaseModel):
    term: str
    plain: str
    explain: str


class ReportExplanationOut(BaseModel):
    readable: bool
    headline: str
    attention: list[ExplainAttentionOut]
    results: list[ExplainResultOut]
    insights: list[ExplainInsightOut]
    conditions: list[ExplainConditionOut]
    medicines: list[ExplainMedicineOut]
    glossary: list[ExplainGlossaryOut]
    questions: list[str]  # to ask the doctor
    suggestions: list[str]  # questions the patient can ask the explainer
    disclaimer: str


class AskTurn(BaseModel):
    role: Literal["patient", "assistant"]
    text: str = Field(max_length=1500)


class AskIn(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    topic: str | None = Field(default=None, max_length=80, description="A result's key, from 'Explain more' on it.")
    history: list[AskTurn] = Field(default_factory=list, max_length=12)

    @field_validator("question")
    @classmethod
    def tidy_question(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 3:
            raise ValueError("Please write your question in a few words.")
        return value


class AskAnswerOut(BaseModel):
    answer: str
    source: str  # "rules" (fixed rules from the report) or the name of the AI that re-worded it
    intent: str
    emergency: bool
    topics: list[str]
    followups: list[str]
    disclaimer: str


# --- body weight and height (services/body_measurements.py) ---------------------------------------------


class BodyMeasurementIn(BaseModel):
    """Weight in kg or lb (converted and stored in kg) and/or height in cm. Nothing is filled in for a
    missing value, and the ranges are checked in services/body_measurements.py."""

    weight: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    weight_unit: Literal["kg", "lb"] = "kg"
    height_cm: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    measured_on: date | None = None  # defaults to today

    @field_validator("measured_on")
    @classmethod
    def not_in_future(cls, value: date | None) -> date | None:
        if value is not None and value > clock.today():
            raise ValueError("The date cannot be in the future.")
        return value


class BodyMeasurementOut(BaseModel):
    id: int
    weight_kg: float | None
    height_cm: float | None
    measured_on: date
    added_by_role: str  # patient or doctor
    added_by_name: str | None  # the doctor's name, when a doctor entered it
    created_at: datetime


class BodyMeasurementUpdate(BaseModel):
    """Only the fields that are sent change; `null` clears the weight or the height. What is left must
    still hold a weight or a height."""

    weight: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    weight_unit: Literal["kg", "lb"] = "kg"
    height_cm: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    measured_on: date | None = None

    @field_validator("measured_on")
    @classmethod
    def not_in_future(cls, value: date | None) -> date | None:
        if value is not None and value > clock.today():
            raise ValueError("The date cannot be in the future.")
        return value


class LatestReadingOut(BaseModel):
    value: float
    measured_on: date
    added_by_role: str  # patient or doctor


class WeightChangeOut(BaseModel):
    percent: float  # negative for a loss
    from_kg: float
    from_date: date
    to_kg: float
    to_date: date
    window_days: int
    threshold_percent: float
    wording: str  # "significant weight loss, for physician review"
    basis: str


class BodySummaryOut(BaseModel):
    """What the patient sees: the latest values and the BMI as a number, with neutral wording."""

    weight: LatestReadingOut | None
    height: LatestReadingOut | None
    bmi: float | None
    bmi_note: str | None  # neutral: the number is not a verdict


class DoctorBodySummaryOut(BodySummaryOut):
    """What the doctor sees: the category (or why there is none) and the weight-change flags."""

    bmi_category: str | None
    bmi_category_note: str | None
    bmi_asian_note: str | None
    pregnancy: "PregnancyStateOut"
    weight_current: bool | None  # null when no weight; False: older than the app rule (demo) allows
    weight_max_age_days: int
    weight_change_flags: list[WeightChangeOut]
    change_since_previous: WeightChangeOut | None
    disclaimer: str


class PregnancyStatusIn(BaseModel):
    status: Literal["pregnant", "not_pregnant", "not_recorded"]  # not_recorded clears it


class PregnancyStateOut(BaseModel):
    status: str  # pregnant, not_pregnant or not_recorded: what the checks use
    set_on: date | None  # when it was last set (also when it has expired)
    set_by_role: str | None  # patient or doctor
    expired: bool  # an old "pregnant" status counts as not recorded: ask for an update
    max_months: int  # the app rule (demo) behind "old"


PatientProfileOut.model_rebuild()
DoctorBodySummaryOut.model_rebuild()


# --- Cycle tracking (female patients only) -----------------------------------------------------------------------


class CycleSettingsIn(BaseModel):
    usual_cycle_length: int = Field(ge=15, le=90)
    usual_period_length: int = Field(ge=1, le=15)
    last_period_start: date | None = None  # optional; only used while no period is logged yet
    share_with_doctors: bool | None = None  # None leaves it as it is (off for a new setup)
    goal: str | None = None  # track, conceive or health; None leaves it as it is
    discreet: bool | None = None  # hide the word "period" on the dashboard tile; None leaves it as it is

    @field_validator("goal")
    @classmethod
    def known_goal(cls, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        if value not in cycle_rules.GOALS:
            raise ValueError("Choose track, conceive or health.")
        return value


class CycleSettingsOut(BaseModel):
    usual_cycle_length: int
    usual_period_length: int
    share_with_doctors: bool
    goal: str | None = None
    discreet: bool = False
    late_choice: str | None = None


class CyclePeriodIn(BaseModel):
    start_date: date
    end_date: date | None = None
    gap_flag: str | None = None  # missed, forgot, illness or stress: the gap before this period is not a cycle

    @field_validator("gap_flag")
    @classmethod
    def known_flag(cls, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        if value not in cycle_rules.GAP_FLAGS:
            raise ValueError("Choose missed, forgot, illness or stress.")
        return value


class CyclePeriodOut(BaseModel):
    id: int
    start_date: date
    end_date: date | None
    length_days: int | None  # None while ongoing
    ongoing: bool
    gap_flag: str | None = None


class CycleLateChoiceIn(BaseModel):
    choice: str

    @field_validator("choice")
    @classmethod
    def known_choice(cls, value: str) -> str:
        if value not in cycle_rules.LATE_CHOICES:
            raise ValueError("Choose missed, forgot or pregnant_possible.")
        return value


class CycleDayLogIn(BaseModel):
    flow: str | None = None
    symptoms: list[str] = Field(default_factory=list, max_length=12)
    moods: list[str] = Field(default_factory=list, max_length=8)
    temperature_c: float | None = Field(default=None, ge=34, le=42)
    note: str | None = Field(default=None, max_length=500)
    discharge: str | None = None
    sex: bool | None = None
    sleep: str | None = None
    energy: str | None = None
    lh_test: str | None = None

    @field_validator("discharge", "sleep", "energy", "lh_test")
    @classmethod
    def known_choice(cls, value: str | None, info) -> str | None:
        if value in (None, ""):
            return None
        allowed = {
            "discharge": cycle_rules.DISCHARGE,
            "sleep": cycle_rules.SLEEP,
            "energy": cycle_rules.ENERGY,
            "lh_test": cycle_rules.LH_TEST,
        }[info.field_name]
        if value not in allowed:
            raise ValueError(f"Choose one of: {', '.join(allowed)}.")
        return value

    @field_validator("flow")
    @classmethod
    def known_flow(cls, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        if value not in cycle_rules.FLOWS:
            raise ValueError("Choose spotting, light, medium or heavy.")
        return value

    @field_validator("symptoms")
    @classmethod
    def known_symptoms(cls, value: list[str]) -> list[str]:
        if any(item not in cycle_rules.SYMPTOMS for item in value):
            raise ValueError("Choose symptoms from the list.")
        return list(dict.fromkeys(value))

    @field_validator("moods")
    @classmethod
    def known_moods(cls, value: list[str]) -> list[str]:
        if any(item not in cycle_rules.MOODS for item in value):
            raise ValueError("Choose moods from the list.")
        return list(dict.fromkeys(value))


class CycleDayLogOut(BaseModel):
    log_date: date
    flow: str | None
    symptoms: list[str]
    moods: list[str]
    temperature_c: float | None
    note: str | None
    discharge: str | None = None
    sex: bool | None = None
    sleep: str | None = None
    energy: str | None = None
    lh_test: str | None = None


class CycleInsightsOut(BaseModel):
    paused: bool = False
    cycle_lengths: list[dict] = Field(default_factory=list)  # {start, length, counted}
    symptoms_by_phase: dict[str, list[dict]] = Field(default_factory=dict)  # phase -> [{symptom, days}]
    tips: dict[str, str] = Field(default_factory=dict)
    current_phase: str | None = None
    note: str | None = None


class CyclePredictionOut(BaseModel):
    next_period: date
    range_start: date
    range_end: date
    ovulation: date
    fertile_start: date
    fertile_end: date
    cycle_length: int
    confidence: str  # low, medium or high
    based_on_cycles: int
    confidence_reason: str = ""


class CycleTodayOut(BaseModel):
    kind: str
    headline: str
    cycle_day: int | None
    phase: str | None
    days: int | None
    late_needs_answer: bool = False


class CycleAveragesOut(BaseModel):
    cycles_counted: int
    cycle_length: float | None
    period_length: float | None
    shortest_cycle: int | None
    longest_cycle: int | None
    variation_days: int | None
    regularity: str | None  # regular, irregular, or null (needs 3 or more cycles in the last 12 months)


class CycleWarningOut(BaseModel):
    code: str
    text: str


class CycleOverviewOut(BaseModel):
    available: bool  # false for anyone who is not a female patient: nothing else is returned
    set_up: bool = False
    paused: bool = False  # pregnant: predictions and warnings are paused
    today_date: date | None = None
    settings: CycleSettingsOut | None = None
    today: CycleTodayOut | None = None
    prediction: CyclePredictionOut | None = None
    averages: CycleAveragesOut | None = None
    warnings: list[CycleWarningOut] = Field(default_factory=list)
    current_period: CyclePeriodOut | None = None
    last_period_start: date | None = None
    note: str | None = None


class CycleCalendarDay(BaseModel):
    day: date
    period: bool
    predicted_period: bool
    fertile: bool
    ovulation: bool
    logged: bool  # a daily log exists (shown as a dot)
    flow: str | None


class CycleCalendarOut(BaseModel):
    month: str
    paused: bool
    days: list[CycleCalendarDay]


class CycleDoctorSummaryOut(BaseModel):
    shared: bool
    paused: bool = False
    last_period_start: date | None = None
    averages: CycleAveragesOut | None = None
    warnings: list[CycleWarningOut] = Field(default_factory=list)
    note: str | None = None


# --- health tracker: blood pressure, blood sugar, weight and BMI ----------------------------------------------------


class VitalsSettingsIn(BaseModel):
    share_with_doctors: bool = True
    remind_bp: bool = False
    remind_sugar: bool = False
    remind_weight: bool = False


class VitalsSettingsOut(VitalsSettingsIn):
    pass


class VitalReadingIn(BaseModel):
    kind: Literal["bp", "sugar"]
    systolic: int | None = Field(default=None, ge=50, le=300)
    diastolic: int | None = Field(default=None, ge=30, le=200)
    glucose_mg_dl: float | None = Field(default=None, ge=20, le=600)
    context: str | None = None
    measured_at: datetime | None = None  # default: now
    note: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def whole_reading(self) -> "VitalReadingIn":
        if self.kind == "bp":
            if self.systolic is None or self.diastolic is None:
                raise ValueError("Enter both blood pressure numbers.")
            if self.systolic <= self.diastolic:
                raise ValueError("The upper number must be higher than the lower number.")
            self.glucose_mg_dl, self.context = None, None
        else:
            if self.glucose_mg_dl is None:
                raise ValueError("Enter the sugar reading in mg/dL.")
            if self.context not in vitals_rules.SUGAR_CONTEXTS:
                raise ValueError("Choose fasting, 2 hours after a meal, or random.")
            self.systolic, self.diastolic = None, None
        if self.note is not None:
            self.note = self.note.strip() or None
        return self


class VitalCategoryOut(BaseModel):
    key: str
    label: str
    tone: str


class VitalWarningOut(BaseModel):
    code: str
    level: str
    title: str
    text: str


class VitalReadingOut(BaseModel):
    id: int | None  # null for an earlier free-text entry, which is read-only
    kind: str
    systolic: int | None
    diastolic: int | None
    glucose_mg_dl: float | None
    context: str | None
    context_label: str | None
    measured_at: datetime
    note: str | None
    earlier_entry: bool
    category: VitalCategoryOut | None


class VitalTrackerTodayOut(BaseModel):
    last: VitalReadingOut | None
    logged_today: bool
    warnings: list[VitalWarningOut]
    paused_note: str | None


class WeightTodayOut(BaseModel):
    last_kg: float | None
    last_date: date | None
    height_cm: float | None
    bmi: float | None
    band: VitalCategoryOut | None
    band_note: str | None
    logged_today: bool
    warnings: list[VitalWarningOut]


class VitalsOverviewOut(BaseModel):
    pregnant: bool
    pregnancy_note: str | None
    advisory_note: str
    settings: VitalsSettingsOut
    bp: VitalTrackerTodayOut
    sugar: VitalTrackerTodayOut
    weight: WeightTodayOut


class VitalStatsOut(BaseModel):
    count: int
    average: float | None
    highest: float | None
    lowest: float | None
    percent_in_range: float | None
    average_diastolic: float | None
    highest_diastolic: float | None
    lowest_diastolic: float | None


class VitalPointOut(BaseModel):
    at: datetime
    systolic: int | None = None
    diastolic: int | None = None
    value: float | None = None
    context: str | None = None


class VitalsTrendOut(BaseModel):
    kind: str
    days: int
    points: list[VitalPointOut]
    stats: VitalStatsOut
    paused_note: str | None


class VitalsDoctorTrackerOut(BaseModel):
    last: VitalReadingOut | None
    stats: VitalStatsOut
    warnings: list[VitalWarningOut]


class VitalsDoctorSummaryOut(BaseModel):
    shared: bool
    pregnant: bool | None = None
    paused_note: str | None = None
    bp: VitalsDoctorTrackerOut | None = None
    sugar: VitalsDoctorTrackerOut | None = None
    days: int | None = None
    note: str | None = None


# --- consultation decision support (history retrieval, patient context, clinical NLP) ----------------------------


class ConsultationSymptom(BaseModel):
    text: Annotated[str, Field(min_length=2, max_length=200)]
    duration: Annotated[str, Field(max_length=60)] | None = None
    severity: Literal["mild", "moderate", "severe"] | None = None

    @field_validator("text", "duration", mode="before")
    @classmethod
    def _strip(cls, value):
        return " ".join(value.split()) if isinstance(value, str) and value.strip() else (None if value == "" else value)


class ConsultationVitals(BaseModel):
    """New vital signs taken in this consultation (entered by the doctor; none is assumed)."""

    temperature_c: Annotated[float, Field(ge=30, le=45)] | None = None
    pulse: Annotated[int, Field(ge=20, le=250)] | None = None
    respiratory_rate: Annotated[int, Field(ge=4, le=80)] | None = None
    spo2: Annotated[int, Field(ge=50, le=100)] | None = None
    systolic: Annotated[int, Field(ge=50, le=300)] | None = None
    diastolic: Annotated[int, Field(ge=30, le=200)] | None = None

    @model_validator(mode="after")
    def _pair(self):
        if (self.systolic is None) != (self.diastolic is None):
            raise ValueError("Give both blood pressure numbers or neither.")
        if self.systolic is not None and self.systolic <= self.diastolic:
            raise ValueError("The top blood pressure number must be higher than the bottom one.")
        return self


class ConsultationFindings(BaseModel):
    examination: Annotated[str, Field(max_length=2000)] | None = None
    vitals: ConsultationVitals = Field(default_factory=ConsultationVitals)


class ConsultationCreate(BaseModel):
    symptoms: Annotated[list[ConsultationSymptom], Field(min_length=1, max_length=20)]
    observations: Annotated[str, Field(max_length=4000)] | None = None
    findings: ConsultationFindings = Field(default_factory=ConsultationFindings)


class ConsultationEventOut(BaseModel):
    step: str
    detail: dict[str, Any]
    created_at: datetime


class ConsultationMeta(BaseModel):
    id: int
    patient_id: int
    status: str
    doctor_name: str
    created_at: datetime
    symptom_count: int


class ConsultationDiagnosisOut(BaseModel):
    id: int
    status: str
    source: str
    entity_name: str | None
    entity_kind: str | None
    entity_certainty: str | None
    code: str
    description: str
    words_found: float | None
    uncertainty: str | None
    matched_text: str | None
    evidence: list[str]
    note: str | None
    decided_at: datetime | None


class DiagnosisDecision(BaseModel):
    note: Annotated[str, Field(max_length=500)] | None = None


class DiagnosisAdd(BaseModel):
    code: Annotated[str, Field(min_length=3, max_length=10)]
    note: Annotated[str, Field(max_length=500)] | None = None


class IcdCodeOut(BaseModel):
    code: str
    description: str
    words_found: float
    uncertainty: str
    matched_text: str


class IcdSearchOut(BaseModel):
    items: list[IcdCodeOut]
    note: str


class ConsultationOut(BaseModel):
    id: int
    patient_id: int
    status: str
    doctor_name: str
    created_at: datetime
    symptoms: list[dict[str, Any]]
    observations: str | None
    findings: dict[str, Any]
    context: dict[str, Any]
    extraction: dict[str, Any]
    events: list[ConsultationEventOut]
    diagnoses: list[ConsultationDiagnosisOut]
    diagnosis_blocked: dict[str, Any] | None
    classifier: dict[str, Any]
    diagnosis_confirmed: bool
    note: str


class ConsultationHistoryOut(BaseModel):
    patient_id: int
    history: dict[str, Any]
    note: str


class CandidateAssessment(BaseModel):
    """What the doctor enters for the medicine-options step: things a record does not hold. Anything left empty is
    treated as not entered (the options then say what is missing), never as a negative answer."""

    fever_pain: Annotated[int, Field(ge=0, le=5)] | None = None
    centor: Annotated[int, Field(ge=0, le=4)] | None = None
    family_origin: Literal["black_african_or_african_caribbean", "other"] | None = None
    ace_inhibitor_not_tolerated: bool | None = None
    ccb_not_tolerated: bool | None = None
    metformin_not_tolerated: bool | None = None
    first_choice_failed_or_unsuitable: bool | None = None
    complicated_uti: bool | None = None
    fever: bool | None = None
    serious_illness_signs: bool | None = None
    severe_systemic_infection: bool | None = None
    suppurative_complications: bool | None = None
    gi_bleeding: bool | None = None
    clarithromycin_exposure: bool | None = None
    h_pylori: Literal["positive", "negative", "not_tested"] | None = None
    ppi_response: Literal["adequate", "inadequate"] | None = None


class CandidateRunCreate(BaseModel):
    diagnosis_id: int
    assessment: CandidateAssessment = Field(default_factory=CandidateAssessment)


class CandidateDecisionIn(BaseModel):
    group: Annotated[str, Field(min_length=1, max_length=60)]
    decision: Literal["select", "reject"]
    reason: Annotated[str, Field(max_length=500)] | None = None
    confirmed: Annotated[list[Annotated[str, Field(max_length=400)]], Field(max_length=20)] = Field(
        default_factory=list
    )


class CandidateRunOut(BaseModel):
    id: int
    run_no: int
    consultation_id: int
    diagnosis_id: int | None
    code: str
    created_at: datetime
    kb_version: str
    assessment: dict[str, Any]
    outcome: str
    result: dict[str, Any]
    decisions: list[dict[str, Any]]
    current: bool
    policy: list[str]
    next_step: str


# --- patient help chat (services/help_chat.py) ------------------------------------------------------------
class HelpChatTurn(BaseModel):
    role: Literal["patient", "assistant"]
    text: str = Field(max_length=1500)


class HelpChatIn(BaseModel):
    message: str = Field(min_length=2, max_length=1000)
    history: list[HelpChatTurn] = Field(default_factory=list, max_length=10)

    @field_validator("message")
    @classmethod
    def tidy_message(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Please write your question in a few words.")
        return value


class HelpChatLink(BaseModel):
    label: str
    href: str


class HelpChatOut(BaseModel):
    answer: str
    source: str  # "rules" (fixed wording) or the name of the AI that wrote it
    emergency: bool
    suggestions: list[HelpChatLink]
    disclaimer: str


# --- clinic location (routers/clinic_location.py) --------------------------------------------------------
class PlaceOut(BaseModel):
    name: str
    address: str
    city: str
    latitude: float
    longitude: float


class ClinicLocationIn(BaseModel):
    clinic_name: str = Field(min_length=2, max_length=180)
    address: str = Field(min_length=3, max_length=400)
    city: str | None = Field(default=None, max_length=80)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    @field_validator("clinic_name", "address", "city")
    @classmethod
    def tidy_text(cls, value: str | None) -> str | None:
        return _clean(value)


class ClinicLocationOut(BaseModel):
    clinic_name: str
    address: str | None
    city: str | None
    latitude: float | None
    longitude: float | None


class MedicineStreakOut(BaseModel):
    current_streak: int
    best_streak: int
    today_taken: int
    today_total: int
    milestones_reached: list[int]
