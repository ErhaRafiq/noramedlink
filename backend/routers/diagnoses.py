"""Diagnoses and suggested tests (Part C). Thin: identity, access, then services/diagnoses."""

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor, require_patient
from models import Diagnosis, TestOrder, User
from pagination import Page, PageParams, page_params, paginate
from services import audit
from services.dashboard_access import patient_with_active_grant
from services.diagnoses import catalogue, service

doctor_router = APIRouter(tags=["diagnoses"])
patient_router = APIRouter(prefix="/patient", tags=["diagnoses"])


class DiagnosisIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    icd_code: str | None = Field(default=None, max_length=10)
    severity: str
    patient_summary: str = Field(min_length=3, max_length=2000)
    notes_doc: dict[str, Any] | None = None
    symptoms: list[str] = Field(default_factory=list, max_length=30)
    advice: str | None = Field(default=None, max_length=4000)
    follow_up_date: date | None = None
    prescription_ids: list[int] = Field(default_factory=list, max_length=20)
    change_note: str | None = Field(default=None, max_length=300)
    publish: bool = False

    @field_validator("severity")
    @classmethod
    def _severity(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in service.SEVERITIES:
            raise ValueError("severity must be mild, moderate or severe")
        return value

    @field_validator("symptoms")
    @classmethod
    def _symptoms(cls, value: list[str]) -> list[str]:
        return [s.strip()[:120] for s in value if s.strip()]


class TestIn(BaseModel):
    __test__ = False
    name: str = Field(min_length=2, max_length=160)
    reason: str = Field(min_length=3, max_length=1000)
    urgency: str = "routine"
    prep: str | None = Field(default=None, max_length=1000)
    due_date: date | None = None
    diagnosis_id: int | None = None

    @field_validator("urgency")
    @classmethod
    def _urgency(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in service.URGENCIES:
            raise ValueError("urgency must be routine, soon or urgent")
        return value


class TestsIn(BaseModel):
    tests: list[TestIn] = Field(min_length=1, max_length=15)


class ResultIn(BaseModel):
    report_id: int


def _data(payload: DiagnosisIn, db: Session, doctor: User, patient: User) -> dict[str, Any]:
    return {
        "title": payload.title.strip(),
        "icd_code": (payload.icd_code or "").strip().upper() or None,
        "severity": payload.severity,
        "patient_summary": payload.patient_summary.strip(),
        "notes_doc": service.clean_notes(payload.notes_doc),
        "symptoms": payload.symptoms,
        "advice": (payload.advice or "").strip() or None,
        "follow_up_date": payload.follow_up_date,
        "prescription_ids": service.own_prescription_ids(db, doctor, patient, payload.prescription_ids),
    }


# --- doctor --------------------------------------------------------------------------------------------


@doctor_router.get("/doctor/test-catalogue", response_model=dict[str, Any])
def test_catalogue(doctor: User = Depends(require_doctor)):
    return {
        "items": catalogue.tests(),
        "note": "Common tests with usual preparation. Demo list, not clinically reviewed: check it for your patient.",
    }


@doctor_router.get("/doctor/patients/{patient_id}/diagnoses", response_model=Page[dict])
def list_diagnoses(
    patient_id: int,
    params: PageParams = Depends(page_params),
    doctor: User = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    patient = patient_with_active_grant(db, doctor, patient_id, area="diagnoses")
    query = service.visible_to_doctor(db, doctor, patient.id).order_by(Diagnosis.created_at.desc(), Diagnosis.id.desc())
    return paginate(query, params, lambda d: service.doctor_out(db, d, doctor))


@doctor_router.post(
    "/doctor/patients/{patient_id}/diagnoses", status_code=status.HTTP_201_CREATED, response_model=dict[str, Any]
)
def create_diagnosis(
    patient_id: int, payload: DiagnosisIn, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    row = service.create(db, doctor, patient, _data(payload, db, doctor, patient), payload.publish)
    audit.record(
        db, doctor, "diagnosis.create", patient_id=patient.id, target_type="diagnosis", target_id=row.id, commit=False
    )
    if payload.publish:
        audit.record(
            db,
            doctor,
            "diagnosis.publish",
            patient_id=patient.id,
            target_type="diagnosis",
            target_id=row.id,
            commit=False,
        )
    db.commit()
    db.refresh(row)
    return service.doctor_out(db, row, doctor, history=True)


@doctor_router.get("/doctor/patients/{patient_id}/diagnoses/{diagnosis_id}", response_model=dict[str, Any])
def get_diagnosis(
    patient_id: int, diagnosis_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    row = service.get_for_doctor(db, doctor, patient.id, diagnosis_id)
    audit.record(db, doctor, "diagnosis.view", patient_id=patient.id, target_type="diagnosis", target_id=row.id,
                 once_per=audit.VIEW_WINDOW)  # fmt: skip
    return service.doctor_out(db, row, doctor, history=True)


@doctor_router.put("/doctor/patients/{patient_id}/diagnoses/{diagnosis_id}", response_model=dict[str, Any])
def edit_diagnosis(
    patient_id: int,
    diagnosis_id: int,
    payload: DiagnosisIn,
    doctor: User = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    row = service.get_own(db, doctor, patient.id, diagnosis_id)
    was_draft = row.status == "draft"
    service.edit(db, doctor, row, _data(payload, db, doctor, patient), payload.change_note)
    audit.record(
        db, doctor, "diagnosis.edit", patient_id=patient.id, target_type="diagnosis", target_id=row.id, commit=False
    )
    if was_draft and payload.publish:
        service.publish(db, row)
        audit.record(
            db,
            doctor,
            "diagnosis.publish",
            patient_id=patient.id,
            target_type="diagnosis",
            target_id=row.id,
            commit=False,
        )
    db.commit()
    db.refresh(row)
    return service.doctor_out(db, row, doctor, history=True)


@doctor_router.post("/doctor/patients/{patient_id}/diagnoses/{diagnosis_id}/publish", response_model=dict[str, Any])
def publish_diagnosis(
    patient_id: int, diagnosis_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    row = service.get_own(db, doctor, patient.id, diagnosis_id)
    service.publish(db, row)
    audit.record(
        db, doctor, "diagnosis.publish", patient_id=patient.id, target_type="diagnosis", target_id=row.id, commit=False
    )
    db.commit()
    db.refresh(row)
    return service.doctor_out(db, row, doctor, history=True)


@doctor_router.post("/doctor/patients/{patient_id}/diagnoses/{diagnosis_id}/resolve", response_model=dict[str, Any])
def resolve_diagnosis(
    patient_id: int, diagnosis_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    row = service.get_own(db, doctor, patient.id, diagnosis_id)
    service.resolve(row)
    audit.record(
        db, doctor, "diagnosis.resolve", patient_id=patient.id, target_type="diagnosis", target_id=row.id, commit=False
    )
    db.commit()
    db.refresh(row)
    return service.doctor_out(db, row, doctor, history=True)


@doctor_router.get("/doctor/patients/{patient_id}/tests", response_model=Page[dict])
def list_tests(
    patient_id: int,
    params: PageParams = Depends(page_params),
    doctor: User = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    patient = patient_with_active_grant(db, doctor, patient_id, area="tests")
    query = (
        db.query(TestOrder)
        .filter(TestOrder.patient_id == patient.id)
        .order_by(TestOrder.created_at.desc(), TestOrder.id.desc())
    )
    rows = paginate(query, params, lambda t: {**service.test_out(t, db), "mine": t.doctor_id == doctor.id})
    if any(item.get("report") for item in rows["items"]):
        audit.record(db, doctor, "test.result_view", patient_id=patient.id, once_per=audit.VIEW_WINDOW)
    return rows


@doctor_router.post(
    "/doctor/patients/{patient_id}/tests", status_code=status.HTTP_201_CREATED, response_model=dict[str, Any]
)
def suggest_tests(
    patient_id: int, payload: TestsIn, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    rows = service.suggest_tests(db, doctor, patient, [t.model_dump() for t in payload.tests])
    for row in rows:
        audit.record(
            db, doctor, "test.suggest", patient_id=patient.id, target_type="test_order", target_id=row.id, commit=False
        )
    db.commit()
    return {"items": [{**service.test_out(r, db), "mine": True} for r in rows]}


@doctor_router.post("/doctor/patients/{patient_id}/tests/{test_id}/cancel", response_model=dict[str, Any])
def cancel_test(patient_id: int, test_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    from datetime import UTC, datetime

    patient = patient_with_active_grant(db, doctor, patient_id)
    row = db.query(TestOrder).filter(TestOrder.id == test_id, TestOrder.patient_id == patient.id).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This test does not exist.")
    if row.doctor_id != doctor.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the doctor who suggested this test can cancel it.")
    if row.status != "suggested":
        raise HTTPException(status.HTTP_409_CONFLICT, "This test is already finished or cancelled.")
    row.status = "cancelled"
    row.cancelled_at = datetime.now(UTC)
    audit.record(
        db, doctor, "test.cancel", patient_id=patient.id, target_type="test_order", target_id=row.id, commit=False
    )
    db.commit()
    return {**service.test_out(row, db), "mine": True}


# --- patient -------------------------------------------------------------------------------------------


@patient_router.get("/care-summary", response_model=dict[str, Any])
def care_summary(patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    new = (
        service.patient_visible(db, patient)
        .filter(Diagnosis.status == "published", Diagnosis.patient_seen_at.is_(None))
        .count()
    )
    todo = db.query(TestOrder).filter(TestOrder.patient_id == patient.id, TestOrder.status == "suggested").count()
    return {"new_diagnoses": new, "tests_to_do": todo}


@patient_router.get("/diagnoses", response_model=Page[dict])
def my_diagnoses(
    params: PageParams = Depends(page_params), patient: User = Depends(require_patient), db: Session = Depends(get_db)
):
    query = service.patient_visible(db, patient).order_by(Diagnosis.published_at.desc(), Diagnosis.id.desc())
    return paginate(query, params, lambda d: service.patient_out(db, d))


@patient_router.get("/diagnoses/{diagnosis_id}", response_model=dict[str, Any])
def my_diagnosis(diagnosis_id: int, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    from datetime import UTC, datetime

    row = service.patient_get(db, patient, diagnosis_id)
    if row.patient_seen_at is None:
        row.patient_seen_at = datetime.now(UTC)
        db.commit()
        db.refresh(row)
    out = service.patient_out(db, row)
    out["is_new"] = False
    return out


@patient_router.get("/tests", response_model=Page[dict])
def my_tests(
    status_filter: str | None = Query(default=None, alias="status", pattern="^(suggested|done|cancelled)$"),
    params: PageParams = Depends(page_params),
    patient: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    query = db.query(TestOrder).filter(TestOrder.patient_id == patient.id)
    if status_filter:
        query = query.filter(TestOrder.status == status_filter)
    query = query.order_by(TestOrder.created_at.desc(), TestOrder.id.desc())
    return paginate(query, params, lambda t: service.test_out(t, db))


@patient_router.post("/tests/seen", response_model=dict[str, Any])
def tests_seen(patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    from datetime import UTC, datetime

    db.query(TestOrder).filter(TestOrder.patient_id == patient.id, TestOrder.patient_seen_at.is_(None)).update(
        {TestOrder.patient_seen_at: datetime.now(UTC)}, synchronize_session=False
    )
    db.commit()
    return {"ok": True}


@patient_router.post("/tests/{test_id}/done", response_model=dict[str, Any])
def test_done(test_id: int, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    row = service.own_test(db, patient, test_id)
    service.mark_done(row)
    db.commit()
    return service.test_out(row, db)


@patient_router.post("/tests/{test_id}/result", response_model=dict[str, Any])
def test_result(
    test_id: int, payload: ResultIn, patient: User = Depends(require_patient), db: Session = Depends(get_db)
):
    row = service.own_test(db, patient, test_id)
    service.attach_result(db, patient, row, payload.report_id)
    db.commit()
    return service.test_out(row, db)
