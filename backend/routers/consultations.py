"""Consultation decision support for doctors with an active grant: automatic history retrieval, the combined patient
context and the clinical NLP step. The doctor enters only what is new; the treating doctor stays responsible."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor
from models import Consultation, User
from pagination import Page, PageParams, page_params, paginate
from rate_limit import AI_LIMIT, limiter
from schemas import (
    ConsultationCreate,
    ConsultationEventOut,
    ConsultationHistoryOut,
    ConsultationMeta,
    ConsultationOut,
)
from services import audit
from services.consult import consultations, history
from services.dashboard_access import patient_with_active_grant

router = APIRouter(prefix="/doctor/patients/{patient_id}", tags=["consultations"])


def _out(consultation: Consultation) -> ConsultationOut:
    return ConsultationOut(
        id=consultation.id,
        patient_id=consultation.patient_id,
        status=consultation.status,
        doctor_name=consultation.doctor_name,
        created_at=consultation.created_at,
        symptoms=consultation.symptoms,
        observations=consultation.observations,
        findings=consultation.findings,
        context=consultations.context_of(consultation),
        extraction=consultation.extraction,
        events=[
            ConsultationEventOut(step=e.step, detail=e.detail, created_at=e.created_at) for e in consultation.events
        ],
        note=consultations.NOTE,
    )


@router.get("/consult/history", response_model=ConsultationHistoryOut)
def get_history(patient_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    """The patient's history, retrieved from the record with sources, dates and gaps. Read-only."""
    patient = patient_with_active_grant(db, doctor, patient_id, area="consultation history")
    audit.record(db, doctor, "consult.history_view", patient_id=patient.id, detail="history for a consultation",
                 once_per=audit.VIEW_WINDOW)  # fmt: skip
    return ConsultationHistoryOut(patient_id=patient.id, history=history.retrieve(db, patient), note=consultations.NOTE)


@router.post("/consultations", response_model=ConsultationOut, status_code=status.HTTP_201_CREATED)
@limiter.limit(AI_LIMIT)
def start_consultation(
    request: Request,
    patient_id: int,
    payload: ConsultationCreate,
    doctor: User = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    return _out(consultations.create(db, doctor, patient, payload))


@router.get("/consultations", response_model=Page[ConsultationMeta])
def list_consultations(
    patient_id: int,
    page: PageParams = Depends(page_params),
    doctor: User = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    query = (
        db.query(Consultation)
        .filter(Consultation.patient_id == patient.id, Consultation.doctor_id == doctor.id)
        .order_by(Consultation.created_at.desc(), Consultation.id.desc())
    )
    return paginate(
        query,
        page,
        lambda c: ConsultationMeta(id=c.id, patient_id=c.patient_id, status=c.status, doctor_name=c.doctor_name,
                                   created_at=c.created_at, symptom_count=len(c.symptoms or [])),
    )  # fmt: skip


@router.get("/consultations/{consultation_id}", response_model=ConsultationOut)
def get_consultation(
    patient_id: int, consultation_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    patient = patient_with_active_grant(db, doctor, patient_id)
    consultation = (
        db.query(Consultation)
        .filter(
            Consultation.id == consultation_id,
            Consultation.patient_id == patient.id,
            Consultation.doctor_id == doctor.id,
        )
        .first()
    )
    if consultation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This consultation does not exist.")
    audit.record(db, doctor, "consult.view", patient_id=patient.id, target_type="consultation",
                 target_id=consultation.id, detail="consultation record", once_per=audit.VIEW_WINDOW)  # fmt: skip
    return _out(consultation)
