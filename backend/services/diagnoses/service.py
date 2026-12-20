"""Diagnoses and suggested tests (Part C): the rules, kept out of the router.

Who may do what:
- write, edit, publish, resolve: only the doctor who wrote the diagnosis, and only while holding an active grant;
- read: a doctor with an active grant sees every published or resolved diagnosis of that patient and only their own
  drafts; the patient sees their own published and resolved ones, never a draft;
- every save is a new row in `diagnosis_versions`, so what was said before stays readable."""

from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from models import Diagnosis, DiagnosisVersion, PatientReport, Prescription, TestOrder, User
from services import notifications
from services.diagnoses import richtext
from services.mscie import prescribing

SEVERITIES = ("mild", "moderate", "severe")
URGENCIES = ("routine", "soon", "urgent")
MEDICINE_NOTE = "Your doctor wrote this for you. It is not a substitute for talking to them."


def _404(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"This {what} does not exist.")


def clean_notes(doc: Any) -> dict[str, Any]:
    try:
        return richtext.validate(doc)
    except richtext.RichTextError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc


def own_prescription_ids(db: Session, doctor: User, patient: User, ids: list[int]) -> list[int]:
    """Only prescriptions this doctor wrote for this patient (so each passed the medication-safety check)."""
    wanted = list(dict.fromkeys(ids))
    if not wanted:
        return []
    found = {
        p.id
        for p in db.query(Prescription).filter(
            Prescription.id.in_(wanted),
            Prescription.patient_id == patient.id,
            Prescription.doctor_id == doctor.id,
            Prescription.status == "confirmed",
        )
    }
    if found != set(wanted):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "A medicine you chose is not one of your confirmed prescriptions."
        )
    return wanted


def latest(diagnosis: Diagnosis) -> DiagnosisVersion:
    return diagnosis.versions[-1]


def version_out(v: DiagnosisVersion) -> dict[str, Any]:
    return {
        "version": v.version,
        "title": v.title,
        "icd_code": v.icd_code,
        "severity": v.severity,
        "patient_summary": v.patient_summary,
        "notes_doc": v.notes_doc,
        "symptoms": v.symptoms,
        "advice": v.advice,
        "follow_up_date": v.follow_up_date,
        "prescription_ids": v.prescription_ids,
        "edited_by_id": v.edited_by_id,
        "change_note": v.change_note,
        "created_at": v.created_at,
    }


def _medicines(db: Session, patient_id: int, ids: list[int]) -> list[dict[str, Any]]:
    if not ids:
        return []
    rows = db.query(Prescription).filter(Prescription.id.in_(ids), Prescription.patient_id == patient_id).all()
    return [prescribing.to_patient_out(p) for p in rows if p.status == "confirmed"]


def _author(diagnosis: Diagnosis) -> dict[str, Any]:
    return {"doctor_id": diagnosis.doctor_id, "doctor_name": diagnosis.doctor_name}


def doctor_out(db: Session, diagnosis: Diagnosis, viewer: User, history: bool = False) -> dict[str, Any]:
    current = latest(diagnosis)
    out = {
        "id": diagnosis.id,
        "patient_id": diagnosis.patient_id,
        **_author(diagnosis),
        "status": diagnosis.status,
        "mine": diagnosis.doctor_id == viewer.id,
        "version": diagnosis.current_version,
        "created_at": diagnosis.created_at,
        "updated_at": diagnosis.updated_at,
        "published_at": diagnosis.published_at,
        "resolved_at": diagnosis.resolved_at,
        "current": version_out(current),
        "medicines": _medicines(db, diagnosis.patient_id, current.prescription_ids),
    }
    if history:
        out["versions"] = [version_out(v) for v in reversed(diagnosis.versions)]
    return out


def patient_out(db: Session, diagnosis: Diagnosis, doctor_photo_ok: bool = False) -> dict[str, Any]:
    current = latest(diagnosis)
    return {
        "id": diagnosis.id,
        **_author(diagnosis),
        "status": diagnosis.status,
        "is_new": diagnosis.status == "published" and diagnosis.patient_seen_at is None,
        "version": diagnosis.current_version,
        "published_at": diagnosis.published_at,
        "resolved_at": diagnosis.resolved_at,
        "updated_at": diagnosis.updated_at,
        "current": {k: v for k, v in version_out(current).items() if k not in ("edited_by_id", "change_note")},
        "medicines": _medicines(db, diagnosis.patient_id, current.prescription_ids),
        "note": MEDICINE_NOTE,
    }


# --- diagnoses -----------------------------------------------------------------------------------------


def visible_to_doctor(db: Session, doctor: User, patient_id: int):
    return db.query(Diagnosis).filter(
        Diagnosis.patient_id == patient_id,
        or_(Diagnosis.status != "draft", Diagnosis.doctor_id == doctor.id),
    )


def get_for_doctor(db: Session, doctor: User, patient_id: int, diagnosis_id: int) -> Diagnosis:
    row = visible_to_doctor(db, doctor, patient_id).filter(Diagnosis.id == diagnosis_id).first()
    if row is None:
        raise _404("diagnosis")
    return row


def get_own(db: Session, doctor: User, patient_id: int, diagnosis_id: int) -> Diagnosis:
    """The diagnosis, only when this doctor wrote it. Another doctor who can read it gets a 403, not a 404."""
    row = get_for_doctor(db, doctor, patient_id, diagnosis_id)
    if row.doctor_id != doctor.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the doctor who wrote this diagnosis can change it.")
    return row


def _add_version(diagnosis: Diagnosis, doctor: User, data: dict[str, Any], note: str | None) -> DiagnosisVersion:
    version = DiagnosisVersion(
        diagnosis_id=diagnosis.id,
        version=len(diagnosis.versions) + 1,
        edited_by_id=doctor.id,
        change_note=(note or None),
        **data,
    )
    diagnosis.versions.append(version)
    diagnosis.current_version = version.version
    return version


def create(db: Session, doctor: User, patient: User, data: dict[str, Any], publish: bool) -> Diagnosis:
    diagnosis = Diagnosis(patient_id=patient.id, doctor_id=doctor.id, doctor_name=doctor.full_name, status="draft")
    db.add(diagnosis)
    db.flush()
    diagnosis.versions = []
    _add_version(diagnosis, doctor, data, None)
    if publish:
        _publish(db, diagnosis)
    return diagnosis


def _publish(db: Session, diagnosis: Diagnosis) -> None:
    diagnosis.status = "published"
    diagnosis.published_at = datetime.now(UTC)
    diagnosis.patient_seen_at = None
    notifications.diagnosis_shared(
        db, diagnosis.patient_id, diagnosis.doctor_name, diagnosis.id, diagnosis.current_version
    )


def edit(db: Session, doctor: User, diagnosis: Diagnosis, data: dict[str, Any], note: str | None) -> None:
    if diagnosis.status == "resolved":
        raise HTTPException(status.HTTP_409_CONFLICT, "A resolved diagnosis cannot be changed. Write a new one.")
    _add_version(diagnosis, doctor, data, note)
    if diagnosis.status == "published":
        diagnosis.patient_seen_at = None
        notifications.diagnosis_shared(
            db, diagnosis.patient_id, diagnosis.doctor_name, diagnosis.id, diagnosis.current_version
        )


def publish(db: Session, diagnosis: Diagnosis) -> None:
    if diagnosis.status != "draft":
        raise HTTPException(status.HTTP_409_CONFLICT, "This diagnosis is already shared with the patient.")
    _publish(db, diagnosis)


def resolve(diagnosis: Diagnosis) -> None:
    if diagnosis.status != "published":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only a shared diagnosis can be marked resolved.")
    diagnosis.status = "resolved"
    diagnosis.resolved_at = datetime.now(UTC)


def patient_visible(db: Session, patient: User):
    return db.query(Diagnosis).filter(Diagnosis.patient_id == patient.id, Diagnosis.status != "draft")


def patient_get(db: Session, patient: User, diagnosis_id: int) -> Diagnosis:
    row = patient_visible(db, patient).filter(Diagnosis.id == diagnosis_id).first()
    if row is None:
        raise _404("diagnosis")
    return row


# --- tests ---------------------------------------------------------------------------------------------


def test_out(order: TestOrder, db: Session | None = None) -> dict[str, Any]:
    report = None
    if order.report_id and db is not None:
        row = db.get(PatientReport, order.report_id)
        if row is not None:
            report = {"id": row.id, "title": row.title}
    return {
        "id": order.id,
        "patient_id": order.patient_id,
        "doctor_id": order.doctor_id,
        "doctor_name": order.doctor_name,
        "diagnosis_id": order.diagnosis_id,
        "name": order.name,
        "reason": order.reason,
        "urgency": order.urgency,
        "prep": order.prep,
        "due_date": order.due_date,
        "status": order.status,
        "done_at": order.done_at,
        "report": report,
        "is_new": order.status == "suggested" and order.patient_seen_at is None,
        "created_at": order.created_at,
    }


def suggest_tests(db: Session, doctor: User, patient: User, items: list[dict[str, Any]]) -> list[TestOrder]:
    if items and any(i.get("diagnosis_id") for i in items):
        ids = {i["diagnosis_id"] for i in items if i.get("diagnosis_id")}
        found = {d.id for d in visible_to_doctor(db, doctor, patient.id).filter(Diagnosis.id.in_(ids))}
        if found != ids:
            raise _404("diagnosis")
    rows = [
        TestOrder(patient_id=patient.id, doctor_id=doctor.id, doctor_name=doctor.full_name, **item) for item in items
    ]
    db.add_all(rows)
    db.flush()
    notifications.tests_suggested(db, patient.id, doctor.full_name, len(rows), f"{rows[0].id}")
    return rows


def own_test(db: Session, patient: User, test_id: int) -> TestOrder:
    row = db.query(TestOrder).filter(TestOrder.id == test_id, TestOrder.patient_id == patient.id).first()
    if row is None:
        raise _404("test")
    return row


def mark_done(order: TestOrder) -> None:
    if order.status == "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "Your doctor cancelled this test.")
    if order.status != "done":
        order.status = "done"
        order.done_at = datetime.now(UTC)


def attach_result(db: Session, patient: User, order: TestOrder, report_id: int) -> None:
    report = (
        db.query(PatientReport).filter(PatientReport.id == report_id, PatientReport.patient_id == patient.id).first()
    )
    if report is None:
        raise _404("report")
    mark_done(order)
    order.report_id = report.id
    if order.doctor_id:
        notifications.test_result_uploaded(db, order.doctor_id, patient.id, order.id)
