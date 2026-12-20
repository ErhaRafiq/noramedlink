"""The audit log (FR-8.3, FR-14.3): who viewed or changed whose record, and when.

Rows hold no medical text: `detail` is a short system label ("clinical summary", "2 items, 1 override"),
never a diagnosis, medicine name or what a patient typed. Writing a row commits (a viewed page that
only reads still leaves its trace). Repeated views by the same doctor of the same area are logged once
per window, so a refreshing dashboard does not flood the log.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from models import AuditLog, User

# action -> what a person reads (patients see their own access history; admins filter by action)
ACTIONS = {
    "record.view": "viewed the patient's record",
    "file.view": "opened an uploaded report",
    "access.code_issued": "created a one-time access code",
    "access.grant": "was given access to the record",
    "access.end": "ended access to the record",
    "health_entry.add": "added to the health record",
    "health_entry.update": "changed the health record",
    "health_entry.remove": "removed from the health record",
    "body_measurement.add": "added a weight or height reading",
    "body_measurement.update": "changed a weight or height reading",
    "body_measurement.remove": "removed a weight or height reading",
    "pregnancy_status.set": "set the pregnancy status",
    "cycle.sharing_on": "switched on sharing the cycle summary with doctors",
    "cycle.sharing_off": "switched off sharing the cycle summary with doctors",
    "cycle.summary_view": "viewed the shared cycle summary",
    "cycle.delete_all": "erased all cycle tracking data",
    "cycle.late_choice": "answered what happened to a late period",
    "vitals.sharing_on": "switched on sharing the blood pressure and sugar summary with doctors",
    "vitals.sharing_off": "switched off sharing the blood pressure and sugar summary with doctors",
    "vitals.summary_view": "viewed the blood pressure and sugar summary",
    "vitals.delete_all": "erased all blood pressure and sugar tracker data",
    "consult.history_view": "opened the history for a consultation",
    "consult.create": "started a consultation",
    "consult.diagnosis": "recorded a diagnosis decision in a consultation",
    "consult.view": "opened a consultation record",
    "consult.candidates": "generated medicine options for a confirmed diagnosis",
    "consult.candidate_decision": "decided on a medicine option in a consultation",
    "diagnosis.create": "wrote a diagnosis for the patient",
    "diagnosis.publish": "shared a diagnosis with the patient",
    "diagnosis.edit": "changed a diagnosis",
    "diagnosis.resolve": "marked a diagnosis as resolved",
    "diagnosis.view": "opened a diagnosis",
    "test.suggest": "suggested a test",
    "test.cancel": "cancelled a suggested test",
    "test.result_view": "opened a test result",
    "prescription.confirm": "confirmed a prescription",
    "prescription.cancel": "cancelled a prescription",
    "safety.override": "overrode a medication safety alert",
    "home_visit.request": "asked for a home visit",
    "home_visit.offer": "was offered a home visit request",
    "home_visit.accept": "accepted a home visit",
    "home_visit.decline": "declined a home visit request",
    "home_visit.en_route": "set out for a home visit",
    "home_visit.arrive": "arrived for a home visit",
    "home_visit.complete": "finished a home visit",
    "home_visit.close": "closed a home visit with a summary",
    "home_visit.cancel": "cancelled a home visit",
    "home_visit.escalate": "referred a home visit patient to emergency care",
    "home_visit.expire": "a home visit request went unanswered",
    "home_visit.no_doctor": "no doctor was found for a home visit",
    "home_visit.admin_view": "viewed a home visit with its location",
    "account.password_change": "changed their password",
    "account.email_change": "changed their sign-in email",
    "account.deactivate": "deactivated their account",
    "account.reactivate": "signed in again and reactivated their account",
    "account.delete": "deleted their account",
    "account.avatar_change": "changed their profile picture",
    "doctor.clinic_location_change": "changed the clinic location",
    "account.avatar_remove": "removed their profile picture",
    "admin.doctor_approve": "approved a doctor",
    "admin.doctor_reject": "rejected a doctor",
    "admin.pmdc_check": "checked a doctor on the PMDC register",
    "admin.pmdc_manual": "decided a doctor's PMDC verification by hand",
}
VIEW_WINDOW = timedelta(minutes=10)


def patient_wording(label: str) -> str:
    """The same label as the patient reads it: "viewed the patient's record" becomes "viewed your record"."""
    for old, new in (
        ("the health record", "your health record"),
        ("the patient's record", "your record"),
        ("the record", "your record"),
    ):
        label = label.replace(old, new)
    return label


def record(
    db: Session,
    actor: User,
    action: str,
    *,
    patient_id: int | None = None,
    target_type: str | None = None,
    target_id: int | None = None,
    detail: str = "",
    once_per: timedelta | None = None,
    commit: bool = True,
) -> AuditLog | None:
    """Add one audit row (None when the same row was already written inside `once_per`)."""
    if action not in ACTIONS:
        raise ValueError(f"Unknown audit action: {action}")
    detail = detail[:300]
    if once_per is not None:
        since = datetime.now(UTC) - once_per
        same = db.query(AuditLog.id).filter(
            AuditLog.actor_id == actor.id,
            AuditLog.action == action,
            AuditLog.patient_id == patient_id,
            AuditLog.target_id == target_id,
            AuditLog.detail == detail,
            AuditLog.created_at >= since,
        )
        if same.first() is not None:
            return None
    row = AuditLog(
        actor_id=actor.id,
        actor_role=actor.role.lower(),
        action=action,
        target_type=target_type,
        target_id=target_id,
        patient_id=patient_id,
        detail=detail,
    )
    db.add(row)
    if commit:
        db.commit()
    return row


def record_system(
    db: Session,
    action: str,
    *,
    patient_id: int | None = None,
    target_type: str | None = None,
    target_id: int | None = None,
    detail: str = "",
    commit: bool = True,
) -> AuditLog:
    """An audit row for something the server did on its own (an offer that timed out), with no signed-in actor."""
    if action not in ACTIONS:
        raise ValueError(f"Unknown audit action: {action}")
    row = AuditLog(
        actor_id=None,
        actor_role="system",
        action=action,
        target_type=target_type,
        target_id=target_id,
        patient_id=patient_id,
        detail=detail[:300],
    )
    db.add(row)
    if commit:
        db.commit()
    return row
