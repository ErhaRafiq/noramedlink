from datetime import UTC, datetime, time, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_admin
from models import AdminAlert, Appointment, DoctorProfile, PatientReport, SymptomSession, User
from pagination import Page, PageParams, page_params, paginate
from schemas import AdminAlertOut, AdminChartsOut, SymptomStatsOut
from services import admin_alerts, audit, notifications, pmdc
from services.signup_service import pmdc_matches

router = APIRouter(prefix="/api/admin", tags=["admin"])


def utc_now() -> datetime:
    return datetime.now(UTC)


def today_bounds() -> tuple[datetime, datetime]:
    now = utc_now()
    start = datetime.combine(now.date(), time.min, tzinfo=UTC)
    return start, start + timedelta(days=1)


def user_out(user: User) -> dict:
    return {
        "id": user.id,
        "fullName": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "role": user.role.lower(),
        "isActive": user.is_active,
        "isEmailVerified": user.is_email_verified,
        "isIdentityVerified": user.is_identity_verified,
        "createdAt": user.created_at,
        "updatedAt": user.updated_at,
    }


def pending_doctor_out(profile: DoctorProfile) -> dict:
    return {
        "id": profile.id,
        "userId": profile.user_id,
        "fullName": profile.user.full_name if profile.user else "",
        "email": profile.user.email if profile.user else "",
        "phone": profile.user.phone if profile.user else "",
        "pmdcNumber": profile.pmdc_number,
        "specialization": profile.specialization,
        "hospitalName": profile.hospital_name,
        "verificationStatus": profile.verification_status,
        "createdAt": profile.created_at,
        "pmdc": pmdc.status_out(profile).model_dump(mode="json"),
    }


@router.get("/dashboard-stats")
def dashboard_stats(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    today_start, today_end = today_bounds()
    # patient_reports is the single report table (migration 0008 copied medical_documents into it).
    reports_uploaded = db.query(PatientReport.id).count()

    return {
        "totalUsers": db.query(User.id).count(),
        "activeDoctors": (
            db.query(DoctorProfile.id)
            .filter(func.lower(DoctorProfile.verification_status).in_(["approved", "verified"]))
            .count()
        ),
        "reportsUploaded": reports_uploaded,
        "appointmentsToday": (
            db.query(Appointment.id).filter(Appointment.date >= today_start, Appointment.date < today_end).count()
        ),
        "totalPatients": db.query(User.id).filter(func.lower(User.role) == "patient").count(),
        "activeUsers": db.query(User.id).filter(User.is_active.is_(True)).count(),
        "pendingDoctors": (
            db.query(DoctorProfile.id).filter(func.lower(DoctorProfile.verification_status) == "pending").count()
        ),
    }


@router.get("/alerts", response_model=list[AdminAlertOut])
def list_alerts(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    """Open alerts, newest first. They stay here until an administrator acknowledges them."""
    return admin_alerts.open_alerts(db)


@router.post("/alerts/{alert_id}/acknowledge", response_model=AdminAlertOut)
def acknowledge_alert(alert_id: int, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    alert = db.get(AdminAlert, alert_id)
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found.")
    admin_alerts.acknowledge(db, alert, admin)
    db.commit()
    return alert


@router.get("/charts", response_model=AdminChartsOut)
def dashboard_charts(
    days: int = 30,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Counts for the admin charts: appointments per day, sign-ups per day, and where the doctors are.
    Counts only, never a name or a medical detail."""
    days = max(7, min(days, 90))
    since = datetime.combine(utc_now().date() - timedelta(days=days - 1), time.min, tzinfo=UTC)

    def per_day(column) -> dict[str, int]:
        rows = db.query(func.date(column), func.count()).filter(column >= since).group_by(func.date(column)).all()
        return {str(day): count for day, count in rows}

    booked = per_day(Appointment.date)
    signups = per_day(User.created_at)
    series = []
    for offset in range(days):
        day = (since + timedelta(days=offset)).date().isoformat()
        series.append({"date": day, "appointments": booked.get(day, 0), "signups": signups.get(day, 0)})

    cities = (
        db.query(DoctorProfile.city, func.count(DoctorProfile.id))
        .filter(func.lower(DoctorProfile.verification_status).in_(["approved", "verified"]))
        .group_by(DoctorProfile.city)
        .order_by(func.count(DoctorProfile.id).desc(), DoctorProfile.city)
        .limit(12)
        .all()
    )
    status_rows = (
        db.query(func.lower(DoctorProfile.verification_status), func.count(DoctorProfile.id))
        .group_by(func.lower(DoctorProfile.verification_status))
        .all()
    )
    return {
        "days": days,
        "series": series,
        "doctorsByCity": [{"city": city or "Not set", "count": count} for city, count in cities],
        "doctorsByStatus": {status_name or "unknown": count for status_name, count in status_rows},
        "pmdcVerified": db.query(DoctorProfile.id).filter(DoctorProfile.pmdc_verified.is_(True)).count(),
    }


@router.get("/symptom-stats", response_model=SymptomStatsOut)
def symptom_stats(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    """How the symptom checker is used: counts only, never what people typed."""
    week_ago = datetime.now(UTC) - timedelta(days=7)
    by_specialty = (
        db.query(SymptomSession.specialty, func.count(SymptomSession.id))
        .filter(SymptomSession.specialty.is_not(None))
        .group_by(SymptomSession.specialty)
        .order_by(func.count(SymptomSession.id).desc(), SymptomSession.specialty)
        .all()
    )
    return SymptomStatsOut(
        total=db.query(SymptomSession.id).count(),
        emergencies=db.query(SymptomSession.id).filter(SymptomSession.red_flag.is_(True)).count(),
        last_7_days=db.query(SymptomSession.id).filter(SymptomSession.created_at >= week_ago).count(),
        by_specialty=[{"specialty": name, "count": count} for name, count in by_specialty],
    )


@router.get("/users", response_model=Page[dict[str, Any]])
def list_users(
    params: PageParams = Depends(page_params),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return paginate(db.query(User).order_by(User.created_at.desc(), User.id.desc()), params, user_out)


@router.get("/doctors/pending")
def pending_doctors(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    doctors = (
        db.query(DoctorProfile)
        .join(User, DoctorProfile.user_id == User.id)
        .filter(func.lower(DoctorProfile.verification_status) == "pending")
        .order_by(DoctorProfile.created_at.desc())
        .all()
    )
    return [pending_doctor_out(profile) for profile in doctors]


def update_doctor_status(doctor_profile_id: int, next_status: str, db: Session, actor: User) -> dict:
    # Profile id only: falling back to a user id could approve a different doctor
    # whose profile id happens to equal that number.
    profile = db.get(DoctorProfile, doctor_profile_id)
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doctor profile not found.")

    if next_status == "approved":
        duplicate = (
            db.query(DoctorProfile.id)
            .filter(
                DoctorProfile.id != profile.id,
                func.lower(DoctorProfile.verification_status) == "approved",
                pmdc_matches(profile.pmdc_number),
            )
            .first()
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another approved doctor already has this PMDC/PMC number. Check the registration first.",
            )

    changed = profile.verification_status != next_status
    profile.verification_status = next_status
    if changed and next_status in ("approved", "rejected"):
        notifications.doctor_decision(db, profile.user_id, next_status == "approved")
    if profile.user:
        profile.user.is_identity_verified = next_status == "approved"
    db.commit()
    db.refresh(profile)
    audit.record(
        db, actor, "admin.doctor_approve" if next_status == "approved" else "admin.doctor_reject",
        target_type="doctor_profile", target_id=profile.id,
    )  # fmt: skip
    return pending_doctor_out(profile)


@router.patch("/doctors/{doctor_id}/approve")
def approve_doctor(
    doctor_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    result = update_doctor_status(doctor_id, "approved", db, admin)
    # Best effort: ask the PMDC register too, so a doctor who checks out gets the badge without another click.
    # Approval never depends on it: any failure is ignored and the doctor stays approved, not PMDC verified.
    profile = db.get(DoctorProfile, doctor_id)
    if profile is not None and not profile.pmdc_verified:
        try:
            pmdc.run_check(db, profile, admin)
            result = pending_doctor_out(profile)
        except pmdc.PmdcError:
            db.rollback()
    return result


@router.patch("/doctors/{doctor_id}/reject")
def reject_doctor(
    doctor_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return update_doctor_status(doctor_id, "rejected", db, admin)


@router.get("/recent-activity")
def recent_activity(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    activities: list[dict] = []

    for user in db.query(User).order_by(User.created_at.desc()).limit(5).all():
        activities.append(
            {
                "id": f"user-{user.id}",
                "type": "user",
                "title": f"{user.full_name} registered",
                "description": f"{user.role.lower()} account",
                "createdAt": user.created_at,
            }
        )

    for report in db.query(PatientReport).order_by(PatientReport.upload_date.desc()).limit(5).all():
        activities.append(
            {
                "id": f"report-{report.id}",
                "type": "report",
                "title": report.title,
                "description": "Patient report uploaded",
                "createdAt": report.upload_date,
            }
        )

    for appointment in db.query(Appointment).order_by(Appointment.created_at.desc()).limit(5).all():
        activities.append(
            {
                "id": f"appointment-{appointment.id}",
                "type": "appointment",
                "title": appointment.doctor_name,
                "description": appointment.status,
                "createdAt": appointment.created_at,
            }
        )

    return sorted(activities, key=lambda item: item["createdAt"], reverse=True)[:10]
