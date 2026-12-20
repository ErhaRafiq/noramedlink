from datetime import date, datetime, time

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    UniqueConstraint,
    event,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import expression

from database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), default="PATIENT", nullable=False)
    phone: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_identity_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Email 5 minutes before an appointment (services/email_outbox.py). Other emails are not optional.
    email_reminders: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=expression.true(), nullable=False
    )
    dashboard_access_key: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    # The person closed their own account (services/account_closure.py). Signing in again within
    # `reactivation_days` brings it back; an administrator's block leaves this empty and stays blocked.
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Set when the account was deleted: the identity is gone (name, email, phone, profile) and nothing signs in.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # A new sign-in email waiting for its confirmation link; the old one stays in use until then.
    pending_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # The profile picture (services/avatars.py): a path under the uploads folder, never served from there directly.
    avatar_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    avatar_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    patient_profile: Mapped["PatientProfile | None"] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        uselist=False,
        foreign_keys="PatientProfile.user_id",  # the profile also points at users for who set the pregnancy status
    )
    doctor_profile: Mapped["DoctorProfile | None"] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        uselist=False,
        foreign_keys="DoctorProfile.user_id",
    )
    medical_documents: Mapped[list["MedicalDocument"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    patient_reports: Mapped[list["PatientReport"]] = relationship(
        back_populates="patient",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    medicine_history: Mapped[list["MedicineHistory"]] = relationship(
        back_populates="patient",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    health_risk_predictions: Mapped[list["HealthRiskPrediction"]] = relationship(
        back_populates="patient",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    health_tips: Mapped[list["HealthTip"]] = relationship(
        back_populates="patient",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    doctor_summaries: Mapped[list["DoctorSummary"]] = relationship(
        back_populates="patient",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class PatientProfile(Base):
    __tablename__ = "patient_profiles"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    cnic: Mapped[str] = mapped_column(String(20), nullable=False)
    date_of_birth: Mapped[date] = mapped_column(Date, nullable=False)
    gender: Mapped[str] = mapped_column(String(30), nullable=False)
    verification_status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False)
    # Care score and visit streak (services/gamification). Totals are a cache of `points_events`.
    care_score: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    current_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    best_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    streak_freezes: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    # Contact and emergency details the patient keeps up to date (Module 1, FE-2).
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    address: Mapped[str | None] = mapped_column(String(240), nullable=True)
    blood_group: Mapped[str | None] = mapped_column(String(3), nullable=True)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # Pregnancy status: "pregnant" or "not_pregnant"; null means not recorded. Set by the patient or by a doctor
    # with an active grant; a "pregnant" status that is too old counts as not recorded (services/pregnancy.py).
    pregnancy_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    pregnancy_status_set_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pregnancy_status_set_by_role: Mapped[str | None] = mapped_column(String(20), nullable=True)  # patient or doctor
    pregnancy_status_set_by_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    user: Mapped[User] = relationship(back_populates="patient_profile", foreign_keys=[user_id])


class DoctorProfile(Base):
    __tablename__ = "doctor_profiles"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    pmdc_number: Mapped[str] = mapped_column(String(80), nullable=False)
    specialization: Mapped[str] = mapped_column(String(120), nullable=False)
    hospital_name: Mapped[str] = mapped_column(String(180), nullable=False)
    verification_status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False)
    # Doctor score and clinic-day streak (services/gamification). Totals are a cache of `points_events`.
    doctor_score: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    clinic_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    best_clinic_streak: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    patients_seen: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    show_on_leaderboard: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=expression.false(), nullable=False
    )
    # Set by the doctor; what a patient pays online for one consultation (whole PKR). None: not set,
    # so the appointment cannot be paid online yet.
    consultation_fee: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # What patients see on the doctor's card (Module 1, FE-3).
    qualifications: Mapped[str | None] = mapped_column(Text, nullable=True)
    experience_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    languages: Mapped[str | None] = mapped_column(String(200), nullable=True)  # comma-separated
    consultation_modes: Mapped[str] = mapped_column(
        String(40), default="in_clinic", server_default="in_clinic", nullable=False
    )  # online, in_clinic, home
    # PMDC register check (services/pmdc.py). A doctor can be approved and active without it; a verified
    # one carries a badge. True only when the register lists the number as ACTIVE under the doctor's name
    # (or an administrator confirmed it by hand, with a note).
    pmdc_verified: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=expression.false(), nullable=False
    )
    pmdc_outcome: Mapped[str | None] = mapped_column(String(20), nullable=True)  # verified, inactive, ...
    pmdc_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pmdc_register_name: Mapped[str | None] = mapped_column(String(160), nullable=True)  # as the register spells it
    pmdc_register_status: Mapped[str | None] = mapped_column(String(40), nullable=True)  # ACTIVE or In Active
    pmdc_checked_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    pmdc_note: Mapped[str | None] = mapped_column(String(300), nullable=True)  # the reason for a manual decision
    # Home visits (services/home_visits): off until the doctor switches it on. The base location is typed or
    # taken from the browser by the doctor; the radius is how far they travel. Coordinates are never shown
    # to patients; a doctor sees the patient's only as a rounded straight-line distance before accepting.
    home_visits_enabled: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=expression.false(), nullable=False
    )
    service_radius_km: Mapped[float | None] = mapped_column(Float, nullable=True)
    base_latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    base_longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    # What a patient sees when choosing a doctor for a home visit, and the demo marker. gender is "male" or "female"
    # (a patient may ask for a female doctor); home_visit_fee is whole PKR. is_demo marks a seeded demo doctor
    # (scripts/demo_dataset.py): its PMDC badge was simulated, and pmdc_source says where a verification came from
    # ("register", "admin" or "demo seed"; None for rows from before this column).
    gender: Mapped[str | None] = mapped_column(String(10), nullable=True)
    home_visit_fee: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # One appointment length for the whole week (10 minutes unless the doctor chooses otherwise) and an optional gap
    # between patients. Slots are cut from the weekly windows with these two numbers (services/scheduling.py).
    appointment_minutes: Mapped[int] = mapped_column(Integer, default=10, server_default="10", nullable=False)
    gap_minutes: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    # The clinic's street address, chosen from the address search; the coordinates stay in base_latitude/base_longitude.
    clinic_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false(), nullable=False)
    pmdc_source: Mapped[str | None] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    user: Mapped[User] = relationship(back_populates="doctor_profile", foreign_keys=[user_id])


class Appointment(Base):
    __tablename__ = "appointments"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    doctor_name: Mapped[str] = mapped_column(String(180), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    status: Mapped[str] = mapped_column(String(40), default="BOOKED", nullable=False)
    payment_status: Mapped[str] = mapped_column(String(40), default="PENDING", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    specialty: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The length of the booked slot and how the consultation happens (services/scheduling.py).
    duration_minutes: Mapped[int] = mapped_column(Integer, default=30, server_default="30", nullable=False)
    mode: Mapped[str] = mapped_column(String(20), default="in_clinic", server_default="in_clinic", nullable=False)
    # The video-call link the doctor adds to an online appointment (https only); None until they do.
    meeting_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Check-in by the patient and start / finish by the doctor (services/gamification). The status itself is unchanged.
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )
    # One live appointment per doctor and start time: the database refuses a double booking even if two
    # requests race (the cancelled ones do not count).
    __table_args__ = (
        Index(
            "appointments_doctor_slot_uq",
            "doctor_id",
            "date",
            unique=True,
            postgresql_where=text("status <> 'CANCELLED'"),
            sqlite_where=text("status <> 'CANCELLED'"),
        ),
    )


class DoctorAvailability(Base):
    """One weekly window a doctor sees patients, cut into slots of `slot_minutes` (clinic time, UTC+5)."""

    __tablename__ = "doctor_availability"
    __table_args__ = (Index("doctor_availability_doctor_id_idx", "doctor_id", "weekday"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    weekday: Mapped[int] = mapped_column(Integer, nullable=False)  # 0 = Monday ... 6 = Sunday
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    slot_minutes: Mapped[int] = mapped_column(Integer, default=30, server_default="30", nullable=False)


class AppointmentReview(Base):
    """A patient's rating of a completed appointment (one per appointment)."""

    __tablename__ = "appointment_reviews"
    __table_args__ = (Index("appointment_reviews_doctor_id_idx", "doctor_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    appointment_id: Mapped[int] = mapped_column(
        ForeignKey("appointments.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    doctor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)  # 1 to 5
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class EmergencyBooking(Base):
    __tablename__ = "emergency_bookings"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    patient_name: Mapped[str] = mapped_column(String(160), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    symptoms: Mapped[str] = mapped_column(Text, nullable=False)
    doctor_name: Mapped[str] = mapped_column(String(180), nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="SEARCHING", index=True, nullable=False)
    estimated_minutes: Mapped[int] = mapped_column(default=18, nullable=False)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class HomeVisitRequest(Base):
    """One on-demand home visit (Module 6). Replaces the old emergency_bookings, which stay read-only.

    `status` moves only through services/home_visits/states.py; each step stamps its own column. The reason
    is shown to the doctor offered the request; the patient's name, phone, written address and place only to
    the matched doctor after they accept. Never used for emergencies: those are refused before a row is written.
    """

    __tablename__ = "home_visit_requests"
    __table_args__ = (
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="home_visit_latitude_range"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="home_visit_longitude_range"),
        CheckConstraint("match_mode IN ('auto', 'choose')", name="home_visit_match_mode"),
        Index("home_visit_requests_patient_idx", "patient_id", "created_at"),
        Index("home_visit_requests_doctor_idx", "doctor_id", "status"),
        # A doctor is on at most one visit at a time.
        Index(
            "home_visit_one_active_per_doctor_uq",
            "doctor_id",
            unique=True,
            postgresql_where=text("status IN ('accepted', 'en_route', 'arrived')"),
            sqlite_where=text("status IN ('accepted', 'en_route', 'arrived')"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="offered", server_default="offered", nullable=False)
    match_mode: Mapped[str] = mapped_column(String(10), nullable=False)  # auto or choose
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    specialty: Mapped[str] = mapped_column(String(80), nullable=False)  # what the reason points to
    contact_phone: Mapped[str] = mapped_column(String(40), nullable=False)
    address_text: Mapped[str] = mapped_column(Text, nullable=False)  # typed in words, never geocoded
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy_m: Mapped[float | None] = mapped_column(Float, nullable=True)  # None when typed by hand
    location_source: Mapped[str] = mapped_column(String(10), nullable=False)  # device or manual
    eta_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)  # only what the doctor typed
    visit_findings: Mapped[str | None] = mapped_column(Text, nullable=True)
    visit_advice: Mapped[str | None] = mapped_column(Text, nullable=True)
    visit_follow_up: Mapped[str | None] = mapped_column(Text, nullable=True)
    ended_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    # "female" or "male" when the patient asked for that kind of doctor; every offer of this request respects it.
    preferred_gender: Mapped[str | None] = mapped_column(String(10), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    en_route_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    arrived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class HomeVisitOffer(Base):
    """One offer of a request to one doctor, with its window. The first accept wins (see the partial index)."""

    __tablename__ = "home_visit_offers"
    __table_args__ = (
        UniqueConstraint("request_id", "doctor_id", name="home_visit_offer_once_per_doctor"),
        CheckConstraint(
            "outcome IN ('pending', 'accepted', 'declined', 'expired', 'withdrawn')", name="home_visit_offer_outcome"
        ),
        Index("home_visit_offers_doctor_idx", "doctor_id", "outcome"),
        # One live offer per request at a time.
        Index(
            "home_visit_one_pending_offer_uq",
            "request_id",
            unique=True,
            postgresql_where=text("outcome = 'pending'"),
            sqlite_where=text("outcome = 'pending'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("home_visit_requests.id", ondelete="CASCADE"), nullable=False)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)  # 1 = best match
    score: Mapped[float] = mapped_column(Float, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False)  # exact; doctors see it rounded
    outcome: Mapped[str] = mapped_column(String(10), default="pending", server_default="pending", nullable=False)
    offered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    appointment_id: Mapped[int | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    amount: Mapped[int] = mapped_column(nullable=False)
    method: Mapped[str] = mapped_column(String(40), nullable=False)
    purpose: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="PENDING", index=True, nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    reference: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    transaction_id: Mapped[str | None] = mapped_column(String(160), nullable=True)
    invoice_number: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    invoice_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Stripe Checkout: the session that collects this payment; the webhook marks it paid.
    currency: Mapped[str] = mapped_column(String(3), default="pkr", server_default="pkr", nullable=False)
    stripe_session_id: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Refund of a cancelled appointment: requested by us, confirmed only by Stripe's webhook.
    stripe_refund_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class StripeEvent(Base):
    """Stripe webhook events already applied, so a redelivered event changes nothing twice."""

    __tablename__ = "stripe_events"

    id: Mapped[str] = mapped_column(String(255), primary_key=True)  # Stripe's event id (evt_...)
    type: Mapped[str] = mapped_column(String(80), nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Vitals(Base):
    __tablename__ = "vitals"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("vitals_user_id_created_at_idx", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    blood_pressure: Mapped[str] = mapped_column(String(80), nullable=False)
    sugar_level: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PatientVital(Base):
    """Detailed daily vitals (Prisma model PatientVital)."""

    __tablename__ = "patient_vitals"
    __table_args__ = (Index("patient_vitals_patient_id_recorded_at_idx", "patient_id", "recorded_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    blood_pressure_systolic: Mapped[int] = mapped_column(Integer, nullable=False)
    blood_pressure_diastolic: Mapped[int] = mapped_column(Integer, nullable=False)
    heart_rate: Mapped[int] = mapped_column(Integer, nullable=False)
    spo2: Mapped[int] = mapped_column(Integer, nullable=False)
    temperature: Mapped[float] = mapped_column(Float, nullable=False)
    sugar_level: Mapped[float | None] = mapped_column(Float, nullable=True)
    weight: Mapped[float | None] = mapped_column(Float, nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Medication(Base):
    """A patient's medicine schedule. The API exposes `name` as medicine_name and
    `user_id` as patient_id (the Prisma model's duplicate columns are not added)."""

    __tablename__ = "medications"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    dosage: Mapped[str] = mapped_column(String(120), nullable=False)
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="PENDING", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MedicineReminder(Base):
    """A scheduled dose of a medication (Prisma model MedicineReminder)."""

    __tablename__ = "medicine_reminders"
    __table_args__ = (
        Index("medicine_reminders_patient_id_reminder_time_idx", "patient_id", "reminder_time"),
        Index("medicine_reminders_medication_id_idx", "medication_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    medication_id: Mapped[int] = mapped_column(ForeignKey("medications.id", ondelete="CASCADE"), nullable=False)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reminder_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    frequency: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(Text, default="UPCOMING", server_default="UPCOMING", nullable=False)
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    skipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    medication: Mapped["Medication"] = relationship()


class ReminderLog(Base):
    """History of what happened to a medicine reminder (Prisma model ReminderLog)."""

    __tablename__ = "reminder_logs"
    __table_args__ = (
        Index("reminder_logs_patient_id_scheduled_for_idx", "patient_id", "scheduled_for"),
        Index("reminder_logs_reminder_id_idx", "reminder_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    reminder_id: Mapped[int] = mapped_column(ForeignKey("medicine_reminders.id", ondelete="CASCADE"), nullable=False)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False)
    taken_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Reminder(Base):
    __tablename__ = "reminders"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("reminders_user_id_due_at_idx", "user_id", "due_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(40), default="UPCOMING", index=True, nullable=False)
    fcm_token: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class MedicalDocument(Base):
    """Legacy report table, kept read-only. Migration 0008 copied every row into
    patient_reports, which is the only report table the app writes. Never dropped."""

    __tablename__ = "medical_documents"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("medical_documents_user_id_created_at_idx", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    category: Mapped[str] = mapped_column(String(80), default="general-medicine", index=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_url: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    file_type: Mapped[str] = mapped_column(String(30), default="unknown", nullable=False)
    extracted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    ocr_raw_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    edited_ocr_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    extracted_entities: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    possible_report_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    detected_keywords: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    structured_sections: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    scan_status: Mapped[str] = mapped_column(String(30), default="UPLOADED", index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    user: Mapped[User] = relationship(back_populates="medical_documents")
    ai_analyses: Mapped[list["MedicalAiAnalysis"]] = relationship(
        back_populates="medical_document",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @property
    def patient_id(self) -> int:
        return self.user_id

    @patient_id.setter
    def patient_id(self, value: int) -> None:
        self.user_id = value

    @property
    def original_filename(self) -> str:
        return self.file_name

    @original_filename.setter
    def original_filename(self, value: str) -> None:
        self.file_name = value

    @property
    def stored_file_path(self) -> str:
        return self.file_url

    @stored_file_path.setter
    def stored_file_path(self, value: str) -> None:
        self.file_url = value

    @property
    def upload_date(self) -> datetime:
        return self.created_at

    @upload_date.setter
    def upload_date(self, value: datetime) -> None:
        self.created_at = value

    @property
    def ocr_status(self) -> str:
        return self.scan_status

    @ocr_status.setter
    def ocr_status(self, value: str) -> None:
        self.scan_status = value

    @property
    def ocr_cleaned_text(self) -> str | None:
        return self.edited_ocr_text or self.extracted_text

    @ocr_cleaned_text.setter
    def ocr_cleaned_text(self, value: str | None) -> None:
        self.extracted_text = value
        self.edited_ocr_text = value

    @property
    def file_url_alias(self) -> str:
        return self.file_url

    @property
    def report_title(self) -> str:
        return self.title

    @property
    def report_category(self) -> str:
        return self.category


class MedicalDepartment(Base):
    __tablename__ = "medical_departments"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    icon: Mapped[str | None] = mapped_column(String(80), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    reports: Mapped[list["PatientReport"]] = relationship(back_populates="department")


class PatientReport(Base):
    __tablename__ = "patient_reports"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (
        Index("patient_reports_patient_id_upload_date_idx", "patient_id", "upload_date"),
        Index("patient_reports_legacy_medical_document_id_key", "legacy_medical_document_id", unique=True),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    department_id: Mapped[int | None] = mapped_column(
        ForeignKey("medical_departments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    original_file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    # TEXT: legacy reports copied from medical_documents may hold an embedded data: image.
    file_url: Mapped[str] = mapped_column(Text, nullable=False)
    # The medical_documents row this report was copied from (migration 0008); no FK so the
    # legacy table can be retired independently.
    legacy_medical_document_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_type: Mapped[str] = mapped_column(String(30), nullable=False)
    extracted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    formatted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    structured_data_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    extracted_entities: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    rule_warnings: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    validation_status: Mapped[str] = mapped_column(String(30), default="SAFE", index=True, nullable=False)
    validation_results: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    clinical_summary_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    llm_self_check: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    summary_source: Mapped[str] = mapped_column(String(80), default="rule_based", nullable=False)
    ocr_status: Mapped[str] = mapped_column(String(30), default="PENDING", index=True, nullable=False)
    ocr_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    upload_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    patient: Mapped[User] = relationship(back_populates="patient_reports")
    department: Mapped[MedicalDepartment | None] = relationship(back_populates="reports")
    ai_analyses: Mapped[list["MedicalAiAnalysis"]] = relationship(
        back_populates="patient_report",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class MedicalAiAnalysis(Base):
    __tablename__ = "medical_ai_analyses"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("medical_ai_analyses_user_id_created_at_idx", "user_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    medical_record_id: Mapped[int | None] = mapped_column(
        ForeignKey("medical_documents.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    patient_report_id: Mapped[int | None] = mapped_column(
        ForeignKey("patient_reports.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    source: Mapped[str] = mapped_column(String(80), default="rule_based", nullable=False)
    extracted_entities: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    rule_warnings: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    validation_results: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    doctor_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    medical_document: Mapped[MedicalDocument | None] = relationship(back_populates="ai_analyses")
    patient_report: Mapped[PatientReport | None] = relationship(back_populates="ai_analyses")


@event.listens_for(MedicalDocument, "before_insert")
@event.listens_for(MedicalDocument, "before_update")
@event.listens_for(MedicalDocument, "before_delete")
def _reject_medical_document_writes(mapper, connection, target) -> None:
    raise RuntimeError("medical_documents is read-only; write reports to patient_reports.")


class MedicineHistory(Base):
    __tablename__ = "medicine_history"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    medicine_name: Mapped[str] = mapped_column(String(160), nullable=False)
    dosage: Mapped[str] = mapped_column(String(120), nullable=False)
    frequency: Mapped[str] = mapped_column(String(120), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    prescribed_by: Mapped[str | None] = mapped_column(String(160), nullable=True)
    side_effects: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    patient: Mapped[User] = relationship(back_populates="medicine_history")


class HealthRiskPrediction(Base):
    __tablename__ = "health_risk_predictions"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("health_risk_predictions_patient_id_created_at_idx", "patient_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    risk_title: Mapped[str] = mapped_column(String(180), nullable=False)
    risk_level: Mapped[str] = mapped_column(String(20), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    recommendation: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    patient: Mapped[User] = relationship(back_populates="health_risk_predictions")


class HealthTip(Base):
    __tablename__ = "health_tips"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("health_tips_patient_id_created_at_idx", "patient_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    tip_text: Mapped[str] = mapped_column(Text, nullable=False)
    based_on_data: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    patient: Mapped[User] = relationship(back_populates="health_tips")


class DoctorSummary(Base):
    __tablename__ = "doctor_summaries"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (Index("doctor_summaries_patient_id_generated_at_idx", "patient_id", "generated_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    patient: Mapped[User] = relationship(back_populates="doctor_summaries")


class ClinicalSummary(Base):
    """One version of a patient's clinical summary for doctors (ICSE). Each regeneration adds a row;
    earlier versions are kept. Derived data only: built from reports, vitals and medicines."""

    __tablename__ = "clinical_summaries"
    __table_args__ = (
        Index("clinical_summaries_patient_id_generated_at_idx", "patient_id", "generated_at"),
        UniqueConstraint("patient_id", "version", name="clinical_summaries_patient_id_version_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    # The doctor whose request built this version; kept if that account is later removed.
    generated_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    trigger: Mapped[str] = mapped_column(String(300), nullable=False)
    input_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    content_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    summary_text: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(40), default="rule_based", nullable=False)
    is_current: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Prescription(Base):
    """A prescription a doctor confirmed after the medication-safety check (MSCIE). The check result
    and the patient context it used are kept as they were at confirmation."""

    __tablename__ = "prescriptions"
    __table_args__ = (Index("prescriptions_patient_id_created_at_idx", "patient_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    # Kept if the doctor's account is later removed; the name is copied for the record.
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    doctor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="confirmed", nullable=False)  # confirmed | cancelled
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    check_result: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    context_snapshot: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[list["PrescriptionItem"]] = relationship(
        back_populates="prescription", cascade="all, delete-orphan", order_by="PrescriptionItem.position"
    )
    overrides: Mapped[list["SafetyOverride"]] = relationship(
        back_populates="prescription", cascade="all, delete-orphan"
    )


class PrescriptionItem(Base):
    __tablename__ = "prescription_items"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    prescription_id: Mapped[int] = mapped_column(
        ForeignKey("prescriptions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    medicine: Mapped[str] = mapped_column(String(160), nullable=False)  # as chosen by the doctor
    generic: Mapped[str | None] = mapped_column(String(160), nullable=True)  # None: not in the knowledge base
    dose: Mapped[str | None] = mapped_column(String(60), nullable=True)
    frequency: Mapped[str | None] = mapped_column(String(60), nullable=True)
    duration: Mapped[str | None] = mapped_column(String(60), nullable=True)
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    replaced_medicine: Mapped[str | None] = mapped_column(String(160), nullable=True)  # an alternative chosen instead

    prescription: Mapped[Prescription] = relationship(back_populates="items")


class SafetyOverride(Base):
    """A doctor's written reason for prescribing despite a high-risk alert (AGENTS.md 6.5)."""

    __tablename__ = "safety_overrides"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    prescription_id: Mapped[int] = mapped_column(
        ForeignKey("prescriptions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    alert_id: Mapped[str] = mapped_column(String(300), nullable=False)
    alert_severity: Mapped[str] = mapped_column(String(20), nullable=False)
    alert_title: Mapped[str] = mapped_column(String(300), nullable=False)
    justification: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    prescription: Mapped[Prescription] = relationship(back_populates="overrides")


class PatientDashboardAccess(Base):
    __tablename__ = "patient_dashboard_access"
    # Same name as the retired Prisma schema's @@unique([doctorId, patientId]), so existing databases match.
    __table_args__ = (
        UniqueConstraint("doctor_id", "patient_id", name="patient_dashboard_access_doctor_id_patient_id_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(40), default="ACTIVE", nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class RefreshToken(Base):
    """A sign-in session's refresh token (services/sessions.py). Only a hash is stored. Each use
    rotates it: the old row is revoked and a new one issued in the same family. A revoked token
    used again means a stolen copy, so the whole family is revoked."""

    __tablename__ = "refresh_tokens"
    __table_args__ = (Index("refresh_tokens_user_id_idx", "user_id"), Index("refresh_tokens_family_idx", "family_id"))

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    family_id: Mapped[str] = mapped_column(String(32), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DashboardOtpAttempt(Base):
    """Every attempt to redeem a patient dashboard OTP, for rate limiting and audit.
    The OTP code itself is never stored here."""

    __tablename__ = "dashboard_otp_attempts"
    __table_args__ = (Index("dashboard_otp_attempts_actor_id_created_at_idx", "actor_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    context: Mapped[str] = mapped_column(String(20), nullable=False)  # "unlock" (doctor) or "booking" (patient)
    succeeded: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class PatientDashboardOtp(Base):
    __tablename__ = "patient_dashboard_otps"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    code: Mapped[str] = mapped_column(String(12), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SignupOtp(Base):
    __tablename__ = "signup_otps"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    phone: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    role: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    otp_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    attempts: Mapped[int] = mapped_column(default=0, nullable=False)
    verified: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class AuthToken(Base):
    """A one-time secret that proves control of an email address: a 6-digit code (password reset) or a long
    link token (email verification). Only a keyed hash is stored; a code allows 5 wrong tries and expires."""

    __tablename__ = "auth_tokens"
    __table_args__ = (Index("auth_tokens_user_purpose_idx", "user_id", "purpose", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    purpose: Mapped[str] = mapped_column(String(20), nullable=False)  # verify_email, reset_password or change_email
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    attempts: Mapped[int] = mapped_column(default=0, server_default="0", nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class EmailOutbox(Base):
    """One email to send, or that was sent (services/email_outbox.py). Appointment emails are queued in the same
    transaction as the booking and sent by a small worker, so a request never waits on the mail provider and a
    rolled-back booking sends nothing. `dedupe_key` makes each email go once. The row holds names and times to
    render the email with, never a secret and never the reason for a visit; code and verification emails are
    sent at once and only logged here, without their content."""

    __tablename__ = "email_outbox"
    __table_args__ = (Index("email_outbox_due_idx", "status", "send_after"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    to_address: Mapped[str] = mapped_column(String(255), nullable=False)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    context: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    dedupe_key: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    appointment_id: Mapped[int | None] = mapped_column(nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(12), default="pending", server_default="pending", nullable=False)
    attempts: Mapped[int] = mapped_column(default=0, server_default="0", nullable=False)
    send_after: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    provider_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SymptomSession(Base):
    """One run of the symptom checker, kept for the admin counts. The text is what the visitor typed;
    user_id is empty for visitors who were not signed in."""

    __tablename__ = "symptom_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    symptom_text: Mapped[str] = mapped_column(Text, nullable=False)
    red_flag: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    red_flags: Mapped[str] = mapped_column(String(200), default="", server_default="", nullable=False)  # RF ids, ";"
    specialty: Mapped[str | None] = mapped_column(String(80), nullable=True)  # the top suggestion; none on a red flag
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class PatientHealthEntry(Base):
    """One structured allergy, diagnosis or long-term condition on a patient's record. The patient and a
    doctor with an active grant can add and edit; nothing is hard-deleted ("removed" hides it from the list)."""

    __tablename__ = "patient_health_entries"
    __table_args__ = (Index("patient_health_entries_patient_kind_idx", "patient_id", "kind", "status"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(
        String(20), nullable=False
    )  # allergy, diagnosis, chronic_condition or family_history
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    severity: Mapped[str | None] = mapped_column(String(20), nullable=True)  # allergies only: mild, moderate, severe
    since: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active", server_default="active", nullable=False)
    added_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    added_by_role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class BodyMeasurement(Base):
    """One dated weight and/or height reading on a patient's record, entered by the patient or by a doctor
    with an active access grant. A history, never overwritten: a mistaken entry is hidden ("removed"), not
    deleted. The latest active value is what the profile, the summary and the dose check use."""

    __tablename__ = "patient_body_measurements"
    __table_args__ = (
        Index("patient_body_measurements_patient_date_idx", "patient_id", "measured_on"),
        CheckConstraint("weight_kg IS NOT NULL OR height_cm IS NOT NULL", name="body_measurement_has_a_value"),
        CheckConstraint("weight_kg IS NULL OR (weight_kg >= 2 AND weight_kg <= 350)", name="body_weight_range"),
        CheckConstraint("height_cm IS NULL OR (height_cm >= 40 AND height_cm <= 250)", name="body_height_range"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    weight_kg: Mapped[float | None] = mapped_column(Numeric(5, 2, asdecimal=False), nullable=True)
    height_cm: Mapped[float | None] = mapped_column(Numeric(4, 1, asdecimal=False), nullable=True)
    measured_on: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="active", server_default="active", nullable=False)
    added_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    added_by_role: Mapped[str] = mapped_column(String(20), nullable=False)  # patient or doctor
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class AuditLog(Base):
    """Who did what to whose record (FR-8.3, FR-14.3). Holds no medical text: `detail` is a short system label."""

    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_role: Mapped[str] = mapped_column(String(20), nullable=False)
    action: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    target_type: Mapped[str | None] = mapped_column(String(40), nullable=True)
    target_id: Mapped[int | None] = mapped_column(nullable=True)
    patient_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    detail: Mapped[str] = mapped_column(String(300), default="", server_default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class NotificationToken(Base):
    __tablename__ = "notification_tokens"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token: Mapped[str] = mapped_column(String(500), unique=True, nullable=False)
    platform: Mapped[str] = mapped_column(String(40), default="web", nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class Notification(Base):
    __tablename__ = "notifications"
    # Index names from the retired Prisma schema, so existing databases match.
    __table_args__ = (
        Index("notifications_user_id_created_at_idx", "user_id", "created_at"),
        Index("notifications_reminder_id_idx", "reminder_id"),
        Index("notifications_user_status_idx", "user_id", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    reminder_id: Mapped[int | None] = mapped_column(ForeignKey("reminders.id", ondelete="CASCADE"), nullable=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(40), default="UNREAD", nullable=False)
    # Appointment messages (services/notifications.py): the appointment they are about, and what kind. A
    # message with a scheduled_for in the future (a reminder) is not shown until that time.
    appointment_id: Mapped[int | None] = mapped_column(ForeignKey("appointments.id", ondelete="CASCADE"), nullable=True)
    kind: Mapped[str] = mapped_column(String(40), default="general", server_default="general", nullable=False)
    scheduled_for: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Where the notification leads (a page inside the app), when it was read, and a key so an event that is
    # delivered twice (a payment webhook, a retry) is told once (services/notifications.py).
    link: Mapped[str | None] = mapped_column(String(200), nullable=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    dedupe_key: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


class AdminAlert(Base):
    """Something an administrator should look at and acknowledge, such as repeated failed sign-ins on one account
    (services/admin_alerts.py). It stays on the list until acknowledged; there is one open alert per kind and account."""

    __tablename__ = "admin_alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(40), nullable=False)
    severity: Mapped[str] = mapped_column(String(10), default="warning", server_default="warning", nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    subject_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    __table_args__ = (
        Index("admin_alerts_open_idx", "acknowledged_at", "created_at"),
        Index(
            "admin_alerts_open_uq",
            "kind",
            "subject_user_id",
            unique=True,
            postgresql_where=text("acknowledged_at IS NULL"),
        ),
    )


class LoginFailure(Base):
    """Failed sign-ins on one account inside the current window (services/admin_alerts.py). Reset by a good sign-in."""

    __tablename__ = "login_failures"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    window_started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class ClinicListing(Base):
    """A real clinic or doctor's public listing, collected from Google Maps for the home-visit screen's
    "clinics near you" list (services/clinic_directory). Unverified and not on Nora: it has no link to any account,
    so it can never be offered a request, never be matched, and never carries a PMDC badge. Filled by
    scripts/import_clinic_directory.py; nothing in the app writes to it."""

    __tablename__ = "clinic_directory"
    __table_args__ = (
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="clinic_directory_latitude_range"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="clinic_directory_longitude_range"),
        Index("clinic_directory_specialty_idx", "specialty"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # A fingerprint of the name and the place, so importing the same listing again updates it instead of adding it.
    listing_key: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(250), nullable=False)
    category: Mapped[str | None] = mapped_column(String(120), nullable=True)  # Google's own category word
    specialty: Mapped[str] = mapped_column(String(30), nullable=False)  # the group used by the filter
    address: Mapped[str | None] = mapped_column(String(600), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    rating: Mapped[float | None] = mapped_column(Float, nullable=True)  # Google's star rating, not ours
    review_count: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    source: Mapped[str] = mapped_column(String(80), nullable=False)
    collected_on: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


# --- Cycle tracking (female patients only; services/cycle_tracker.py). Never sent to any outside service. ---------


class CycleSettings(Base):
    __tablename__ = "cycle_settings"
    __table_args__ = (
        CheckConstraint("usual_cycle_length BETWEEN 15 AND 90", name="ck_cycle_settings_cycle_length"),
        CheckConstraint("usual_period_length BETWEEN 1 AND 15", name="ck_cycle_settings_period_length"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    usual_cycle_length: Mapped[int] = mapped_column(Integer, nullable=False)
    usual_period_length: Mapped[int] = mapped_column(Integer, nullable=False)
    # Off by default: a doctor sees the summary only with an active access grant AND this switched on.
    share_with_doctors: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=expression.false(), nullable=False
    )
    goal: Mapped[str | None] = mapped_column(String(12), nullable=True)  # track, conceive or health
    discreet: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false(), nullable=False)
    late_choice: Mapped[str | None] = mapped_column(String(20), nullable=True)  # missed, forgot, pregnant_possible
    late_choice_for: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class CyclePeriod(Base):
    __tablename__ = "cycle_periods"
    __table_args__ = (
        CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_cycle_periods_order"),
        CheckConstraint("end_date IS NULL OR end_date - start_date <= 14", name="ck_cycle_periods_max_length"),
        UniqueConstraint("user_id", "start_date", name="uq_cycle_periods_user_start"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)  # null while ongoing
    # The gap before this period was not a real cycle: missed, forgot, illness or stress. Left out of the average.
    gap_flag: Mapped[str | None] = mapped_column(String(12), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CycleDayLog(Base):
    __tablename__ = "cycle_day_logs"
    __table_args__ = (
        UniqueConstraint("user_id", "log_date", name="uq_cycle_day_logs_user_date"),
        CheckConstraint("temperature_c IS NULL OR temperature_c BETWEEN 34 AND 42", name="ck_cycle_day_logs_temp"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    log_date: Mapped[date] = mapped_column(Date, nullable=False)
    flow: Mapped[str | None] = mapped_column(String(10), nullable=True)
    symptoms: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    moods: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    temperature_c: Mapped[float | None] = mapped_column(Numeric(4, 2), nullable=True)
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    extras: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # discharge, sex, sleep, energy, lh_test
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class VitalReading(Base):
    """One blood pressure or blood sugar reading from the health tracker (migration 0029). Numbers, not text:
    the older free-text `vitals` rows stay where they are and are read alongside these."""

    __tablename__ = "vital_readings"
    __table_args__ = (
        Index("ix_vital_readings_user_kind_time", "user_id", "kind", "measured_at"),
        CheckConstraint("kind IN ('bp', 'sugar')", name="ck_vital_readings_kind"),
        CheckConstraint(
            "kind <> 'bp' OR (systolic BETWEEN 50 AND 300 AND diastolic BETWEEN 30 AND 200 AND systolic > diastolic)",
            name="ck_vital_readings_bp",
        ),
        CheckConstraint(
            "kind <> 'sugar' OR (glucose_mg_dl BETWEEN 20 AND 600 AND context IN ('fasting', 'after_meal', 'random'))",
            name="ck_vital_readings_sugar",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    systolic: Mapped[int | None] = mapped_column(Integer, nullable=True)
    diastolic: Mapped[int | None] = mapped_column(Integer, nullable=True)
    glucose_mg_dl: Mapped[float | None] = mapped_column(Numeric(5, 1, asdecimal=False), nullable=True)
    context: Mapped[str | None] = mapped_column(String(12), nullable=True)  # sugar only: fasting, after_meal, random
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class VitalsSettings(Base):
    """A patient's tracker choices. No row means the defaults: doctors with an access grant may see the summary
    (the grant is the consent), and no reminders."""

    __tablename__ = "vitals_settings"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    share_with_doctors: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=expression.true(), nullable=False
    )
    remind_bp: Mapped[bool] = mapped_column(Boolean, default=False, server_default=expression.false(), nullable=False)
    remind_sugar: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=expression.false(), nullable=False
    )
    remind_weight: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=expression.false(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Consultation(Base):
    """One consultation a doctor opened for a patient: what the doctor entered now (symptoms, observations), the
    history the system retrieved for it (kept as it was, with sources and dates) and what each later step produced.
    A completed consultation is never changed: a correction is a new row that points back with `supersedes_id`."""

    __tablename__ = "consultations"
    __table_args__ = (Index("consultations_patient_id_created_at_idx", "patient_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    doctor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default="draft", server_default="draft", nullable=False
    )  # draft | completed | cancelled
    supersedes_id: Mapped[int | None] = mapped_column(
        ForeignKey("consultations.id", ondelete="SET NULL"), nullable=True
    )
    symptoms: Mapped[list] = mapped_column(JSON, default=list, nullable=False)  # [{text, duration, severity}]
    observations: Mapped[str | None] = mapped_column(Text, nullable=True)
    findings: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)  # new examination findings and vitals
    history_snapshot: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    extraction: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    diagnoses: Mapped[list["ConsultationDiagnosis"]] = relationship(
        cascade="all, delete-orphan", order_by="ConsultationDiagnosis.id", viewonly=False
    )
    events: Mapped[list["ConsultationEvent"]] = relationship(
        back_populates="consultation", cascade="all, delete-orphan", order_by="ConsultationEvent.id"
    )


class ConsultationEvent(Base):
    """The governance log of one consultation: each step (history retrieved, entities extracted, diagnosis confirmed,
    candidates filtered, ranked, approved or rejected) with a structured detail. Rows are only added, never changed."""

    __tablename__ = "consultation_events"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    consultation_id: Mapped[int] = mapped_column(
        ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    step: Mapped[str] = mapped_column(String(40), nullable=False)
    detail: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    consultation: Mapped[Consultation] = relationship(back_populates="events")


class ConsultationDiagnosis(Base):
    """A diagnosis considered in a consultation: a code matched to words that were reported (a candidate), or one the
    doctor searched for and added. Only the treating doctor confirms or rejects; a candidate is never a diagnosis
    until then. The row keeps the words, the match and its evidence as they were."""

    __tablename__ = "consultation_diagnoses"
    __table_args__ = (
        CheckConstraint(
            "status IN ('candidate', 'confirmed', 'rejected', 'superseded')", name="ck_consultation_diagnoses_status"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    consultation_id: Mapped[int] = mapped_column(
        ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source: Mapped[str] = mapped_column(String(20), nullable=False)  # suggested | doctor_search
    entity_name: Mapped[str | None] = mapped_column(String(200), nullable=True)  # the words that were matched
    entity_kind: Mapped[str | None] = mapped_column(String(20), nullable=True)  # symptom | condition
    entity_certainty: Mapped[str | None] = mapped_column(String(30), nullable=True)
    code: Mapped[str] = mapped_column(String(10), nullable=False)
    description: Mapped[str] = mapped_column(String(300), nullable=False)
    words_found: Mapped[float | None] = mapped_column(Float, nullable=True)  # text similarity, not a probability
    uncertainty: Mapped[str | None] = mapped_column(String(120), nullable=True)
    matched_text: Mapped[str | None] = mapped_column(String(300), nullable=True)
    evidence: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[str] = mapped_column(String(12), default="candidate", server_default="candidate", nullable=False)
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    decided_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ConsultationCandidateRun(Base):
    """One run of the medicine-options rules (stages 4 to 6) for a confirmed diagnosis: the diagnosis code, what the
    doctor entered, the knowledge-base version and the whole result (every option with its sources, safety status and
    ranking factors) exactly as it was shown. A new run never changes an old one; decisions on options are rows of
    `consultation_events`. Nothing here is a prescription."""

    __tablename__ = "consultation_candidate_runs"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    consultation_id: Mapped[int] = mapped_column(
        ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    diagnosis_id: Mapped[int | None] = mapped_column(
        ForeignKey("consultation_diagnoses.id", ondelete="SET NULL"), nullable=True
    )
    run_no: Mapped[int] = mapped_column(Integer, nullable=False)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    kb_version: Mapped[str] = mapped_column(String(30), nullable=False)
    code: Mapped[str] = mapped_column(String(10), nullable=False)
    assessment: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    outcome: Mapped[str] = mapped_column(String(30), nullable=False)
    result: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Diagnosis(Base):
    """A diagnosis a doctor wrote for a patient (Part C). Draft until published; the text lives in `diagnosis_versions`
    (one row per save), so an edit never overwrites what was said before. Not a consultation candidate: nothing here is
    suggested by a rule or a model."""

    __tablename__ = "diagnoses"
    __table_args__ = (
        CheckConstraint("status IN ('draft', 'published', 'resolved')", name="ck_diagnoses_status"),
        Index("diagnoses_patient_id_created_at_idx", "patient_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    doctor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[str] = mapped_column(String(12), default="draft", server_default="draft", nullable=False)
    current_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    patient_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    versions: Mapped[list["DiagnosisVersion"]] = relationship(
        back_populates="diagnosis", cascade="all, delete-orphan", order_by="DiagnosisVersion.version"
    )


class DiagnosisVersion(Base):
    """One saved state of a diagnosis. Rows are only added."""

    __tablename__ = "diagnosis_versions"
    __table_args__ = (UniqueConstraint("diagnosis_id", "version", name="uq_diagnosis_versions_version"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    diagnosis_id: Mapped[int] = mapped_column(
        ForeignKey("diagnoses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    icd_code: Mapped[str | None] = mapped_column(String(10), nullable=True)
    severity: Mapped[str] = mapped_column(String(10), nullable=False)  # mild | moderate | severe
    patient_summary: Mapped[str] = mapped_column(Text, nullable=False)  # the doctor's plain-language words
    notes_doc: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)  # validated rich-text document
    symptoms: Mapped[list] = mapped_column(JSON, default=list, nullable=False)  # list of short strings
    advice: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    prescription_ids: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    edited_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    change_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    diagnosis: Mapped[Diagnosis] = relationship(back_populates="versions")


class TestOrder(Base):
    """A test a doctor suggested to a patient. The patient marks it done or uploads the result as a report."""

    __tablename__ = "test_orders"
    __test__ = False  # a model, not a pytest class
    __table_args__ = (
        CheckConstraint("status IN ('suggested', 'done', 'cancelled')", name="ck_test_orders_status"),
        CheckConstraint("urgency IN ('routine', 'soon', 'urgent')", name="ck_test_orders_urgency"),
        Index("test_orders_patient_id_created_at_idx", "patient_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    patient_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    doctor_name: Mapped[str] = mapped_column(String(160), nullable=False)
    diagnosis_id: Mapped[int | None] = mapped_column(ForeignKey("diagnoses.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    urgency: Mapped[str] = mapped_column(String(10), default="routine", server_default="routine", nullable=False)
    prep: Mapped[str | None] = mapped_column(Text, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(12), default="suggested", server_default="suggested", nullable=False)
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    report_id: Mapped[int | None] = mapped_column(ForeignKey("patient_reports.id", ondelete="SET NULL"), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    patient_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class PointsEvent(Base):
    """One award in the visit-streak game. Totals are recomputed from these rows. One row per (user, type, appointment)
    or (user, type, day), so an event can never be paid twice."""

    __tablename__ = "points_events"
    __table_args__ = (
        Index("points_events_user_id_created_at_idx", "user_id", "created_at"),
        Index(
            "points_events_once_per_appointment_uq",
            "user_id",
            "type",
            "appointment_id",
            unique=True,
            postgresql_where=text("appointment_id IS NOT NULL"),
        ),
        Index(
            "points_events_once_per_day_uq",
            "user_id",
            "type",
            "event_date",
            unique=True,
            postgresql_where=text("event_date IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[str] = mapped_column(String(10), nullable=False)  # patient | doctor
    appointment_id: Mapped[int | None] = mapped_column(
        ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True
    )
    event_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    points: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class UserBadge(Base):
    __tablename__ = "user_badges"
    __table_args__ = (UniqueConstraint("user_id", "badge_id", name="uq_user_badges_user_badge"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    badge_id: Mapped[str] = mapped_column(String(30), nullable=False)
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
