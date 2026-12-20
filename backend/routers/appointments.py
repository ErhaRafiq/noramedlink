"""Doctor search and appointments (Module 5): the public doctor list and slots, and the signed-in
booking, rescheduling, cancelling, finishing and reviewing. The rules live in services/appointments.py
and services/scheduling.py; this file checks who may do what.
"""

from datetime import UTC, date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, contains_eager

from database import get_db
from dependencies import get_current_user, require_patient
from models import Appointment, AppointmentReview, DoctorProfile, User
from pagination import Page, PageParams, page_params, paginate
from schemas import (
    AppointmentBookingResponse,
    AppointmentCreate,
    AppointmentDoctorOut,
    AppointmentOut,
    AppointmentUpdate,
    DaySlotsOut,
    ReviewIn,
    ReviewOut,
    SlotOut,
    SlotsOut,
)
from services import appointments as booking
from services import scheduling
from services.avatars import avatar_url
from services.dashboard_access import ensure_otp_attempts_allowed, grant_access_by_otp, record_otp_attempt
from services.gamification import service as gamification
from services.profiles import split_list

router = APIRouter(prefix="/appointments", tags=["appointments"])

# Admin approval sets the doctor profile's status to "approved".
VERIFIED_DOCTOR_STATUS = "approved"
DOCTOR_LIMIT = 100
MAX_SLOT_DAYS = 14
SortKey = Literal["soonest", "rating", "fee", "experience", "name"]


def fees_for(db: Session, doctor_ids: set[int]) -> dict[int, int | None]:
    if not doctor_ids:
        return {}
    rows = db.query(DoctorProfile.user_id, DoctorProfile.consultation_fee).filter(DoctorProfile.user_id.in_(doctor_ids))
    return dict(rows.all())


def appointment_to_out(
    appointment: Appointment,
    fees: dict[int, int | None] | None = None,
    reviewed: set[int] | None = None,
    viewer_role: str = "patient",
) -> AppointmentOut:
    """`fees` and `reviewed` are looked up once per page (fees_for, reviewed_ids). The doctor sees the meeting link
    at once; the patient only while the join window is open (15 minutes before the start until the end)."""
    link = appointment.meeting_url
    shown_link = link if link and (viewer_role == "doctor" or booking.join_window_open(appointment)) else None
    return AppointmentOut(
        id=appointment.id,
        user_id=appointment.user_id,
        doctor_id=appointment.doctor_id,
        doctor_name=appointment.doctor_name,
        date=appointment.date,
        duration_minutes=appointment.duration_minutes,
        mode=appointment.mode,
        status=appointment.status,
        payment_status=appointment.payment_status,
        notes=appointment.notes,
        specialty=appointment.specialty,
        reason=appointment.reason,
        meeting_url=shown_link,
        has_meeting_link=bool(link),
        consultation_fee=(fees or {}).get(appointment.doctor_id) if appointment.doctor_id else None,
        reviewed=appointment.id in (reviewed or set()),
        created_at=appointment.created_at,
        updated_at=appointment.updated_at,
    )


def reviewed_ids(db: Session, appointment_ids: list[int]) -> set[int]:
    if not appointment_ids:
        return set()
    rows = db.query(AppointmentReview.appointment_id).filter(AppointmentReview.appointment_id.in_(appointment_ids))
    return {appointment_id for (appointment_id,) in rows}


def one_out(db: Session, appointment: Appointment, viewer_role: str = "patient") -> AppointmentOut:
    doctor_ids = {appointment.doctor_id} if appointment.doctor_id else set()
    return appointment_to_out(appointment, fees_for(db, doctor_ids), reviewed_ids(db, [appointment.id]), viewer_role)


def can_access_appointment(user: User, appointment: Appointment) -> bool:
    role = user.role.lower()
    return role == "admin" or appointment.user_id == user.id or (role == "doctor" and appointment.doctor_id == user.id)


def verified_doctors_query(db: Session):
    """Active doctors whose profile an admin has approved. The only doctors patients may
    discover or book."""
    return (
        db.query(User)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .options(contains_eager(User.doctor_profile))  # the profile comes with the same query, not one per doctor
        .filter(
            func.lower(User.role) == "doctor",
            User.is_active.is_(True),
            func.lower(DoctorProfile.verification_status) == VERIFIED_DOCTOR_STATUS,
        )
    )


def doctor_to_out(
    doctor: User,
    rating: tuple[float, int] | None = None,
    availability: tuple[bool, datetime | None] | None = None,
    has_schedule: bool = False,
) -> AppointmentDoctorOut:
    profile = doctor.doctor_profile
    available_today, next_available = availability or (False, None)
    return AppointmentDoctorOut(
        id=doctor.id,
        doctor_id=doctor.id,
        name=doctor.full_name,
        specialty=profile.specialization if profile else "General Medicine",
        location=profile.hospital_name if profile else "Nora MedLink Clinic",
        rating=rating[0] if rating else None,
        rating_count=rating[1] if rating else 0,
        available_today=available_today,
        next_available=next_available,
        has_schedule=has_schedule,
        consultation_fee=profile.consultation_fee if profile else None,
        qualifications=profile.qualifications if profile else None,
        experience_years=profile.experience_years if profile else None,
        bio=profile.bio if profile else None,
        city=profile.city if profile else None,
        languages=split_list(profile.languages) if profile else [],
        consultation_modes=split_list(profile.consultation_modes) if profile else [],
        avatar_url=avatar_url(doctor),
        pmdc_verified=bool(profile and profile.pmdc_verified),
        pmdc_checked_at=profile.pmdc_checked_at if profile and profile.pmdc_verified else None,
        gender=profile.gender if profile else None,  # type: ignore[arg-type]
        home_visit_fee=profile.home_visit_fee if profile else None,
        is_demo=bool(profile and profile.is_demo),
    )


def filter_doctors(
    doctors: list[AppointmentDoctorOut],
    query: str | None = None,
    specialty: str | None = None,
    available_today: bool | None = None,
    city: str | None = None,
    mode: str | None = None,
    max_fee: int | None = None,
    min_rating: float | None = None,
    sort: SortKey = "soonest",
    pmdc_verified: bool | None = None,
    gender: str | None = None,
) -> list[AppointmentDoctorOut]:
    text = (query or "").strip().lower()
    wanted_specialty = (specialty or "").strip().lower()
    wanted_city = (city or "").strip().lower()

    results = doctors
    if text:
        results = [
            d
            for d in results
            if any(
                text in (value or "").lower() for value in (d.name, d.specialty, d.location, d.city, d.qualifications)
            )
        ]
    if wanted_specialty and wanted_specialty != "all specialties":
        results = [d for d in results if d.specialty.lower() == wanted_specialty]
    if wanted_city:
        results = [d for d in results if wanted_city in f"{d.city or ''} {d.location}".lower()]
    if mode:
        results = [d for d in results if mode in d.consultation_modes]
    if available_today is not None:
        results = [d for d in results if d.available_today == available_today]
    if max_fee is not None:
        # A doctor with no fee set is not "cheap": leave them out when the patient limits the price.
        results = [d for d in results if d.consultation_fee is not None and d.consultation_fee <= max_fee]
    if min_rating is not None:
        results = [d for d in results if d.rating is not None and d.rating >= min_rating]
    if pmdc_verified:
        results = [d for d in results if d.pmdc_verified]
    if gender:
        results = [d for d in results if d.gender == gender]

    far = datetime.max.replace(tzinfo=UTC)
    keys = {
        "soonest": lambda d: (d.next_available or far, d.name.lower()),
        "rating": lambda d: (-(d.rating or 0), -d.rating_count, d.name.lower()),
        "fee": lambda d: (d.consultation_fee if d.consultation_fee is not None else 10**9, d.name.lower()),
        "experience": lambda d: (-(d.experience_years or 0), d.name.lower()),
        "name": lambda d: d.name.lower(),
    }
    return sorted(results, key=keys[sort])[:DOCTOR_LIMIT]


def verified_directory(
    db: Session,
    *,
    query: str | None = None,
    specialty: str | None = None,
    city: str | None = None,
    mode: str | None = None,
    max_fee: int | None = None,
    pmdc_verified: bool | None = None,
    gender: str | None = None,
    specialty_aliases: list[str] | None = None,
) -> list[AppointmentDoctorOut]:
    """Every verified, active doctor who matches the filters, with their real rating, fee and next open slot (also used
    by the symptom checker, with no filters). The filters that need only the doctor's own profile are applied in the
    database, so a search reaches every doctor however many there are; filter_doctors applies all of them again to the
    result (same meaning) and the cap is applied after sorting, never before."""
    selected = verified_doctors_query(db)
    text = (query or "").strip()
    if text:
        like = f"%{text.lower()}%"
        selected = selected.filter(
            or_(
                *(
                    func.lower(func.coalesce(column, "")).like(like)
                    for column in (
                        User.full_name,
                        DoctorProfile.specialization,
                        DoctorProfile.hospital_name,
                        DoctorProfile.city,
                        DoctorProfile.qualifications,
                    )
                )
            )
        )
    if specialty and specialty.strip().lower() != "all specialties":
        selected = selected.filter(func.lower(DoctorProfile.specialization) == specialty.strip().lower())
    if city and city.strip():
        place = func.lower(func.coalesce(DoctorProfile.city, "") + " " + DoctorProfile.hospital_name)
        selected = selected.filter(place.like(f"%{city.strip().lower()}%"))
    if mode:
        selected = selected.filter(DoctorProfile.consultation_modes.like(f"%{mode}%"))
    if max_fee is not None:
        selected = selected.filter(
            DoctorProfile.consultation_fee.is_not(None), DoctorProfile.consultation_fee <= max_fee
        )
    if pmdc_verified:
        selected = selected.filter(DoctorProfile.pmdc_verified.is_(True))
    if gender:
        selected = selected.filter(DoctorProfile.gender == gender)
    if specialty_aliases:  # the symptom checker: only doctors whose listed specialty contains one of these words
        selected = selected.filter(
            or_(*(func.lower(DoctorProfile.specialization).like(f"%{a.lower()}%") for a in specialty_aliases))
        )
    doctors = selected.order_by(User.full_name.asc()).all()
    ids = [doctor.id for doctor in doctors]
    ratings = booking.ratings_for(db, ids)
    windows = scheduling.windows_of(
        db, ids, light=True
    )  # read once, used for both the next open slot and "has a schedule"
    availability = scheduling.directory_availability(db, ids, windows=windows)
    scheduled = {doctor_id for doctor_id, rows in windows.items() if rows}
    return [doctor_to_out(d, ratings.get(d.id), availability.get(d.id), d.id in scheduled) for d in doctors]


def aware(value: datetime) -> datetime:
    """A date without a time zone is taken as clinic time (the browser sends ISO with a zone)."""
    return value.replace(tzinfo=scheduling.CLINIC_TZ) if value.tzinfo is None else value


def get_verified_doctor(db: Session, doctor_id: int) -> User:
    doctor = verified_doctors_query(db).filter(User.id == doctor_id).first()
    if not doctor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doctor not found.")
    return doctor


def get_appointment(db: Session, user: User, appointment_id: int) -> Appointment:
    appointment = db.get(Appointment, appointment_id)
    if not appointment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Appointment not found.")
    if not can_access_appointment(user, appointment):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Appointment access denied.")
    return appointment


# --- public: doctors, slots, reviews -------------------------------------------------------------


@router.get("/doctors", response_model=list[AppointmentDoctorOut])
def list_doctors(
    query: str | None = Query(default=None, max_length=100),
    specialty: str | None = Query(default=None, max_length=120),
    city: str | None = Query(default=None, max_length=80),
    mode: Literal["in_clinic", "online", "home"] | None = None,
    available_today: bool | None = None,
    max_fee: int | None = Query(default=None, ge=0, le=1_000_000),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    sort: SortKey = "soonest",
    pmdc_verified: bool | None = Query(default=None, description="true: only doctors found on the PMDC register"),
    gender: Literal["male", "female"] | None = Query(default=None, description="only female or only male doctors"),
    db: Session = Depends(get_db),
):
    """Verified, active doctors only, with their real rating, fee and next open slot."""
    return filter_doctors(
        verified_directory(
            db,
            query=query,
            specialty=specialty,
            city=city,
            mode=mode,
            max_fee=max_fee,
            pmdc_verified=pmdc_verified,
            gender=gender,
        ),
        query,
        specialty,
        available_today,
        city,
        mode,
        max_fee,
        min_rating,
        sort,
        pmdc_verified,
        gender,
    )


def doctor_card(db: Session, doctor: User) -> AppointmentDoctorOut:
    """One verified doctor as the directory shows them: real rating, fee and next open slot."""
    ids = [doctor.id]
    windows = scheduling.windows_of(db, ids, light=True)
    availability = scheduling.directory_availability(db, ids, windows=windows)
    return doctor_to_out(
        doctor, booking.ratings_for(db, ids).get(doctor.id), availability.get(doctor.id), bool(windows[doctor.id])
    )


@router.get("/doctors/{doctor_id}", response_model=AppointmentDoctorOut)
def get_doctor(doctor_id: int, db: Session = Depends(get_db)):
    """One verified, active doctor (404 for anyone else, so an unapproved doctor cannot be found by id)."""
    return doctor_card(db, get_verified_doctor(db, doctor_id))


@router.get("/doctors/{doctor_id}/slots", response_model=SlotsOut)
def doctor_slots(
    doctor_id: int,
    from_date: date | None = Query(default=None, alias="from"),
    days: int = Query(default=7, ge=1, le=MAX_SLOT_DAYS),
    db: Session = Depends(get_db),
):
    """Bookable times, day by day (clinic time). A slot with available=false is taken or too soon."""
    get_verified_doctor(db, doctor_id)
    first = from_date or scheduling.clinic_date(scheduling.now_utc())
    result = scheduling.slots_range(db, doctor_id, first, days)
    return SlotsOut(
        timezone=scheduling.CLINIC_TZ_NAME,
        days=[
            DaySlotsOut(day=day, slots=[SlotOut(start=s.start, end=s.end, available=s.available) for s in slots])
            for day, slots in result
        ],
    )


@router.get("/doctors/{doctor_id}/reviews", response_model=list[ReviewOut])
def doctor_reviews(doctor_id: int, limit: int = Query(default=10, ge=1, le=50), db: Session = Depends(get_db)):
    """The latest ratings, without the patient's name."""
    get_verified_doctor(db, doctor_id)
    rows = (
        db.query(AppointmentReview)
        .filter(AppointmentReview.doctor_id == doctor_id)
        .order_by(AppointmentReview.created_at.desc())
        .limit(limit)
        .all()
    )
    return [ReviewOut(rating=r.rating, comment=r.comment, created_at=r.created_at) for r in rows]


# --- signed in -----------------------------------------------------------------------------------


@router.get("", response_model=Page[AppointmentOut])
def list_appointments(
    params: PageParams = Depends(page_params),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Appointment)
    if current_user.role.lower() == "doctor":
        # Matched by id only: matching by name would show one doctor another's patients.
        query = query.filter(Appointment.doctor_id == current_user.id)
    else:
        query = query.filter(Appointment.user_id == current_user.id)

    page = paginate(query.order_by(Appointment.date.desc(), Appointment.id.desc()), params, lambda a: a)
    fees = fees_for(db, {a.doctor_id for a in page["items"] if a.doctor_id})
    reviewed = reviewed_ids(db, [a.id for a in page["items"]])
    role = current_user.role.lower()
    return {**page, "items": [appointment_to_out(a, fees, reviewed, role) for a in page["items"]]}


@router.post("", response_model=AppointmentBookingResponse, status_code=status.HTTP_201_CREATED)
def create_appointment(
    payload: AppointmentCreate,
    current_user: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    doctor = get_verified_doctor(db, payload.doctor_id)
    patient_access_otp = payload.patient_access_otp.strip() if payload.patient_access_otp else ""
    if patient_access_otp:
        # Checked before anything is created, so a blocked request books nothing.
        ensure_otp_attempts_allowed(db, current_user.id)
    reason = payload.reason.strip() if payload.reason and payload.reason.strip() else None
    notes = payload.notes.strip() if payload.notes and payload.notes.strip() else reason

    appointment = booking.create(db, current_user, doctor, aware(payload.date), payload.mode, reason, notes)

    db.flush()
    award = gamification.on_booked(db, appointment, current_user)

    dashboard_access_granted = False
    if patient_access_otp:
        dashboard_access_granted = (
            grant_access_by_otp(db, doctor.id, patient_access_otp, expected_patient_id=current_user.id, commit=False)
            is not None
        )
        record_otp_attempt(db, current_user.id, "booking", dashboard_access_granted, commit=False)

    db.commit()
    db.refresh(appointment)
    message = (
        "Appointment booked and temporary dashboard access shared with the doctor."
        if dashboard_access_granted
        else "Appointment booked successfully."
    )
    return AppointmentBookingResponse(
        message=message,
        appointment=one_out(db, appointment),
        dashboard_access_granted=dashboard_access_granted,
        award=award,
    )


@router.put("/{appointment_id}", response_model=AppointmentOut)
def update_appointment(
    appointment_id: int,
    payload: AppointmentUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Patients move or cancel their own booking; the treating doctor completes, marks no-show or cancels."""
    appointment = get_appointment(db, current_user, appointment_id)
    role = current_user.role.lower()
    if payload.payment_status is not None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Payment status changes only when Stripe confirms a payment."
        )
    if role == "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrators do not change appointments.")

    new_status = payload.status.strip().upper() if payload.status is not None else None
    allowed = {"patient": {"CANCELLED"}, "doctor": {"COMPLETED", "NO_SHOW", "CANCELLED"}}[role]
    if new_status is not None and new_status not in allowed:
        who = (
            "Patients can only cancel an appointment."
            if role == "patient"
            else "Choose completed, no-show or cancelled."
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=who)
    if payload.date is not None and role != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the patient can move an appointment.")
    if "meeting_url" in payload.model_fields_set and role != "doctor":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the doctor can add the meeting link.")

    patient = current_user if role == "patient" else db.get(User, appointment.user_id)
    if payload.date is not None:
        booking.reschedule(db, appointment, aware(payload.date), patient)
    if new_status == "CANCELLED":
        booking.cancel(db, appointment, patient, by_doctor=role == "doctor")
    elif new_status is not None:
        booking.finish(db, appointment, new_status)
    if "meeting_url" in payload.model_fields_set:
        booking.set_meeting_link(db, appointment, payload.meeting_url, current_user)
    if payload.notes is not None:
        appointment.notes = payload.notes.strip() or None

    db.commit()
    db.refresh(appointment)
    return one_out(db, appointment, role)


@router.post("/{appointment_id}/review", response_model=ReviewOut, status_code=status.HTTP_201_CREATED)
def review_appointment(
    appointment_id: int,
    payload: ReviewIn,
    current_user: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    """The patient rates a completed appointment, once."""
    appointment = get_appointment(db, current_user, appointment_id)
    review = booking.create_review(db, appointment, payload.rating, payload.comment)
    db.commit()
    db.refresh(review)
    return ReviewOut(rating=review.rating, comment=review.comment, created_at=review.created_at)
