"""A person closing their own account: deactivate (can come back) or delete (the identity and the data go).

Deactivate
- The account is switched off (`is_active` false, `deactivated_at` set) and every session ends. Nothing is removed.
- Signing in again with the right password within REACTIVATION_DAYS switches it back on. After that, or for an
  account an administrator blocked (no `deactivated_at`), the sign-in is refused as always.

Delete (anonymise)
- The user row stays so appointments, payments and the audit log keep their meaning, but the person is gone from it:
  name, email, phone, password, profile details and every record they own are removed. Nothing can sign in to it.
- `DELETE`, `SCRUB` and `KEEP` below classify every column that points at users.id. A test fails when a new table
  is not listed, so a new feature cannot quietly keep personal data after a deletion.
- Uploaded files are removed from disk too.

Neither is offered to an administrator (the last one could lock the system), nor while an appointment or a home
visit is still open: the person finishes or cancels those first, so nobody is left waiting for them.
"""

import logging
import secrets
import shutil
from datetime import UTC, date, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from auth import hash_password
from database import Base
from models import Appointment, AppointmentReview, DoctorProfile, HomeVisitRequest, PatientProfile, User
from services import audit, sessions
from services.file_service import get_upload_root, sanitize_path_segment
from services.home_visits import states

log = logging.getLogger("nora.account")

REACTIVATION_DAYS = 30
CLOSED_APPOINTMENT_STATUSES = ("CANCELLED", "COMPLETED", "NO_SHOW")

# (table, column) -> the rows owned by the person, removed on delete.
DELETE: frozenset[tuple[str, str]] = frozenset(
    {
        ("auth_tokens", "user_id"),
        ("clinical_summaries", "patient_id"),
        ("consultations", "patient_id"),
        ("cycle_day_logs", "user_id"),
        ("cycle_periods", "user_id"),
        ("cycle_settings", "user_id"),
        ("vital_readings", "user_id"),
        ("vitals_settings", "user_id"),
        ("dashboard_otp_attempts", "actor_id"),
        ("diagnoses", "patient_id"),
        ("points_events", "user_id"),
        ("user_badges", "user_id"),
        ("test_orders", "patient_id"),
        ("doctor_availability", "doctor_id"),
        ("doctor_summaries", "patient_id"),
        ("email_outbox", "user_id"),
        ("emergency_bookings", "user_id"),
        ("health_risk_predictions", "patient_id"),
        ("health_tips", "patient_id"),
        ("home_visit_requests", "patient_id"),
        ("login_failures", "user_id"),
        ("medical_ai_analyses", "user_id"),
        ("medical_documents", "user_id"),
        ("medications", "user_id"),
        ("medicine_history", "patient_id"),
        ("medicine_reminders", "patient_id"),
        ("notification_tokens", "user_id"),
        ("notifications", "user_id"),
        ("patient_body_measurements", "patient_id"),
        ("patient_dashboard_access", "doctor_id"),
        ("patient_dashboard_access", "patient_id"),
        ("patient_dashboard_otps", "patient_id"),
        ("patient_health_entries", "patient_id"),
        ("patient_reports", "patient_id"),
        ("patient_vitals", "patient_id"),
        ("prescriptions", "patient_id"),
        ("refresh_tokens", "user_id"),
        ("reminder_logs", "patient_id"),
        ("reminders", "user_id"),
        ("symptom_sessions", "user_id"),
        ("vitals", "user_id"),
    }
)

# (table, column) -> the row stays; the free text and identifying fields in it are blanked (see _scrub_rows).
SCRUB: frozenset[tuple[str, str]] = frozenset(
    {
        ("appointment_reviews", "patient_id"),
        ("appointments", "doctor_id"),
        ("appointments", "user_id"),
        ("doctor_profiles", "user_id"),
        ("patient_profiles", "user_id"),
    }
)

# (table, column) -> the row stays as it is, and why. They hold ids, not identity, once the user row is anonymised.
KEEP: dict[tuple[str, str], str] = {
    ("admin_alerts", "acknowledged_by_id"): "an administrator's id on an alert",
    ("admin_alerts", "subject_user_id"): "an alert about an account id",
    ("appointment_reviews", "doctor_id"): "a rating of the doctor, written by someone else",
    ("audit_logs", "actor_id"): "the audit log has no medical text and must stay whole",
    ("audit_logs", "patient_id"): "the audit log has no medical text and must stay whole",
    ("clinical_summaries", "generated_by_id"): "belongs to another person's record",
    ("consultation_diagnoses", "decided_by_id"): "an id on the doctor's decision, no identity in it",
    ("consultation_candidate_runs", "created_by_id"): "an id on the recorded result, no identity in it",
    ("consultation_events", "actor_id"): "an id in the consultation log, no identity in it",
    ("consultations", "doctor_id"): "belongs to the patient's record",
    ("diagnoses", "doctor_id"): "belongs to the patient's record",
    ("diagnosis_versions", "edited_by_id"): "an id on the doctor's saved version, no identity in it",
    ("doctor_profiles", "pmdc_checked_by_id"): "an administrator's id",
    ("emergency_bookings", "doctor_id"): "belongs to another person's old booking",
    ("home_visit_offers", "doctor_id"): "an offer to a doctor, no identity in it",
    ("home_visit_requests", "doctor_id"): "belongs to another person's visit",
    ("patient_body_measurements", "added_by_id"): "belongs to another person's record",
    ("patient_health_entries", "added_by_id"): "belongs to another person's record",
    ("patient_profiles", "pregnancy_status_set_by_id"): "belongs to another person's record",
    ("payments", "user_id"): "a financial record, kept; it holds no name once the user is anonymised",
    ("prescriptions", "doctor_id"): "belongs to the patient's record",
    ("test_orders", "doctor_id"): "belongs to the patient's record",
    ("safety_overrides", "doctor_id"): "a clinical safety record of another person",
}


def classified() -> set[tuple[str, str]]:
    return set(DELETE) | set(SCRUB) | set(KEEP)


def user_foreign_keys() -> set[tuple[str, str]]:
    """Every (table, column) in the schema that points at users.id."""
    found = set()
    for table in Base.metadata.tables.values():
        for key in table.foreign_keys:
            if key.column.table.name == "users":
                found.add((table.name, key.parent.name))
    return found


def _conflict(problems: list[str]) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=" ".join(problems))


def blockers(db: Session, user: User) -> list[str]:
    """Why this account cannot be closed right now (empty when it can)."""
    if user.role.lower() == "admin":
        return ["Administrator accounts cannot be closed here. Ask another administrator."]
    problems: list[str] = []
    now = datetime.now(UTC)
    column = Appointment.doctor_id if user.role.lower() == "doctor" else Appointment.user_id
    open_appointments = (
        db.query(Appointment.id)
        .filter(column == user.id, Appointment.date >= now, Appointment.status.notin_(CLOSED_APPOINTMENT_STATUSES))
        .count()
    )
    if open_appointments:
        problems.append("You still have upcoming appointments. Cancel or finish them first.")
    owner = HomeVisitRequest.doctor_id if user.role.lower() == "doctor" else HomeVisitRequest.patient_id
    if db.query(HomeVisitRequest.id).filter(owner == user.id, HomeVisitRequest.status.in_(states.ACTIVE)).count():
        problems.append("You have a home visit that is still open. Cancel or finish it first.")
    return problems


def deactivate(db: Session, user: User) -> None:
    """Switch the account off and end every session. Commits."""
    problems = blockers(db, user)
    if problems:
        raise _conflict(problems)
    user.is_active = False
    user.deactivated_at = datetime.now(UTC)
    sessions.revoke_all(db, user)
    audit.record(db, user, "account.deactivate", target_type="user", target_id=user.id, commit=False)
    db.commit()


def can_reactivate(user: User, now: datetime | None = None) -> bool:
    """A person who closed their own account, recently enough, and not a deleted one."""
    if user.is_active or user.deactivated_at is None or user.deleted_at is not None:
        return False
    since = user.deactivated_at if user.deactivated_at.tzinfo else user.deactivated_at.replace(tzinfo=UTC)
    return (now or datetime.now(UTC)) - since <= timedelta(days=REACTIVATION_DAYS)


def reactivate(db: Session, user: User) -> None:
    """Switch a self-deactivated account back on (the caller has checked the password and `can_reactivate`)."""
    user.is_active = True
    user.deactivated_at = None
    audit.record(db, user, "account.reactivate", target_type="user", target_id=user.id, commit=False)
    db.commit()


def _remove_uploads(user_id: int) -> None:
    folder = get_upload_root() / sanitize_path_segment(str(user_id))
    shutil.rmtree(folder, ignore_errors=True)


def _scrub_rows(db: Session, user: User) -> None:
    uid = user.id
    db.execute(update(Appointment).where(Appointment.user_id == uid).values(reason=None, notes=None, meeting_url=None))
    db.execute(
        update(Appointment).where(Appointment.doctor_id == uid).values(doctor_name="Deleted doctor", meeting_url=None)
    )
    db.execute(update(AppointmentReview).where(AppointmentReview.patient_id == uid).values(comment=None))
    db.execute(
        update(PatientProfile)
        .where(PatientProfile.user_id == uid)
        .values(
            cnic="deleted",
            date_of_birth=date(1900, 1, 1),
            gender="Not stated",
            city=None,
            address=None,
            blood_group=None,
            emergency_contact_name=None,
            emergency_contact_phone=None,
            pregnancy_status=None,
            pregnancy_status_set_at=None,
            pregnancy_status_set_by_role=None,
            pregnancy_status_set_by_id=None,
        )
    )
    db.execute(
        update(DoctorProfile)
        .where(DoctorProfile.user_id == uid)
        .values(
            pmdc_number=f"deleted-{uid}",  # frees the number for the person who really holds it
            hospital_name="Deleted",
            consultation_fee=None,
            qualifications=None,
            experience_years=None,
            bio=None,
            city=None,
            languages=None,
            pmdc_verified=False,
            pmdc_outcome=None,
            pmdc_register_name=None,
            pmdc_register_status=None,
            pmdc_note=None,
            home_visits_enabled=False,
            service_radius_km=None,
            base_latitude=None,
            base_longitude=None,
            gender=None,
            home_visit_fee=None,
        )
    )


def delete_account(db: Session, user: User) -> None:
    """Anonymise the account and remove everything it owns. Commits."""
    problems = blockers(db, user)
    if problems:
        raise _conflict(problems)
    uid = user.id
    audit.record(db, user, "account.delete", target_type="user", target_id=uid, commit=False)
    # No revoke_all here: the refresh tokens are deleted below, and an ORM update queued on rows that a direct delete
    # then removes would fail at flush (StaleDataError). Flush the audit row first so nothing is left pending.
    db.flush()

    # Rows the person owns go; the tables are emptied children first so no foreign key stops the delete.
    owned = {}
    for table_name, column_name in DELETE:
        owned.setdefault(table_name, []).append(column_name)
    for table in reversed(Base.metadata.sorted_tables):
        for column_name in owned.get(table.name, ()):
            db.execute(delete(table).where(table.c[column_name] == uid))
    _scrub_rows(db, user)

    user.full_name = "Deleted user"
    user.email = f"deleted-{uid}@deleted.invalid"
    user.phone = ""
    user.hashed_password = hash_password(secrets.token_urlsafe(32))  # nobody knows it: the account cannot sign in
    user.is_active = False
    user.is_email_verified = False
    user.is_identity_verified = False
    user.email_reminders = False
    user.dashboard_access_key = None
    user.pending_email = None
    user.avatar_path = None
    user.avatar_updated_at = None
    user.deactivated_at = None
    user.deleted_at = datetime.now(UTC)
    db.commit()
    _remove_uploads(uid)  # after the commit: a failed delete must not leave rows without their files
    log.info("Account %s deleted", uid)
