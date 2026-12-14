"""Consultation decision support for doctors with an active grant: automatic history retrieval, the combined patient
context and the clinical NLP step. The doctor enters only what is new; the treating doctor stays responsible."""

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor
from models import Consultation, User
from pagination import Page, PageParams, page_params, paginate
from rate_limit import AI_LIMIT, limiter
from schemas import (
    CandidateDecisionIn,
    CandidateRunCreate,
    CandidateRunOut,
    ConsultationCreate,
    ConsultationDiagnosisOut,
    ConsultationEventOut,
    ConsultationHistoryOut,
    ConsultationMeta,
    ConsultationOut,
    DiagnosisAdd,
    DiagnosisDecision,
    IcdSearchOut,
)
from services import audit
from services.consult import consultations, diagnosis, governance, history, icd10
from services.dashboard_access import patient_with_active_grant

router = APIRouter(prefix="/doctor/patients/{patient_id}", tags=["consultations"])


def _diagnosis_out(d) -> ConsultationDiagnosisOut:
    return ConsultationDiagnosisOut(
        id=d.id, status=d.status, source=d.source, entity_name=d.entity_name, entity_kind=d.entity_kind,
        entity_certainty=d.entity_certainty, code=d.code, description=d.description, words_found=d.words_found,
        uncertainty=d.uncertainty, matched_text=d.matched_text, evidence=d.evidence or [], note=d.note,
        decided_at=d.decided_at,
    )  # fmt: skip


def _out(consultation: Consultation) -> ConsultationOut:
    assessment = (consultation.extraction or {}).get("assessment", {})
    return ConsultationOut(
        diagnoses=[_diagnosis_out(d) for d in consultation.diagnoses if d.status != "superseded"],
        diagnosis_blocked=None if assessment.get("sufficient") else {"needs": assessment.get("needs", [])},
        classifier=diagnosis.CLASSIFIER,
        diagnosis_confirmed=bool(diagnosis.confirmed(consultation)),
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


def _open_consultation(db: Session, doctor: User, patient_id: int, consultation_id: int) -> tuple[User, Consultation]:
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
    return patient, consultation


@router.put("/consultations/{consultation_id}", response_model=ConsultationOut)
@limiter.limit(AI_LIMIT)
def update_consultation(
    request: Request, patient_id: int, consultation_id: int, payload: ConsultationCreate,
    doctor: User = Depends(require_doctor), db: Session = Depends(get_db),
):  # fmt: skip
    """New or corrected symptoms on an open consultation: read again, candidates replaced, decisions kept."""
    patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    return _out(consultations.update(db, doctor, patient, consultation, payload))


@router.post("/consultations/{consultation_id}/diagnoses/{diagnosis_id}/confirm", response_model=ConsultationOut)
def confirm_diagnosis(
    patient_id: int, consultation_id: int, diagnosis_id: int, payload: DiagnosisDecision,
    doctor: User = Depends(require_doctor), db: Session = Depends(get_db),
):  # fmt: skip
    _patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    diagnosis.confirm(db, consultation, doctor, diagnosis_id, payload.note)
    return _out(consultation)


@router.post("/consultations/{consultation_id}/diagnoses/{diagnosis_id}/reject", response_model=ConsultationOut)
def reject_diagnosis(
    patient_id: int, consultation_id: int, diagnosis_id: int, payload: DiagnosisDecision,
    doctor: User = Depends(require_doctor), db: Session = Depends(get_db),
):  # fmt: skip
    _patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    diagnosis.reject(db, consultation, doctor, diagnosis_id, payload.note)
    return _out(consultation)


@router.post(
    "/consultations/{consultation_id}/diagnoses", response_model=ConsultationOut, status_code=status.HTTP_201_CREATED
)
def add_diagnosis(
    patient_id: int, consultation_id: int, payload: DiagnosisAdd,
    doctor: User = Depends(require_doctor), db: Session = Depends(get_db),
):  # fmt: skip
    """The doctor's own diagnosis, chosen from the ICD-10-CM search."""
    _patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    diagnosis.add(db, consultation, doctor, payload.code, payload.note)
    return _out(consultation)


@router.post(
    "/consultations/{consultation_id}/candidates", response_model=CandidateRunOut, status_code=status.HTTP_201_CREATED
)
@limiter.limit(AI_LIMIT)
def generate_candidates(
    request: Request, patient_id: int, consultation_id: int, payload: CandidateRunCreate,
    doctor: User = Depends(require_doctor), db: Session = Depends(get_db),
):  # fmt: skip
    """Medicine options for a diagnosis you confirmed: rule-based, each with its guideline source, eligibility, safety
    status and ranking factors. No-candidate, refer and unsupported-diagnosis are normal results. Nothing is prescribed."""
    patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    return governance.generate(
        db, doctor, patient, consultation, payload.diagnosis_id, payload.assessment.model_dump(exclude_none=True)
    )


@router.get("/consultations/{consultation_id}/candidates", response_model=CandidateRunOut | None)
def latest_candidates(
    patient_id: int, consultation_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    """The latest run for this consultation, with the decisions made on it (null when none was run)."""
    patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    audit.record(db, doctor, "consult.view", patient_id=patient.id, target_type="consultation",
                 target_id=consultation.id, detail="medicine options", once_per=audit.VIEW_WINDOW)  # fmt: skip
    return governance.latest_view(db, consultation)


@router.post("/consultations/{consultation_id}/candidates/{run_id}/decision", response_model=CandidateRunOut)
def decide_candidate(
    patient_id: int, consultation_id: int, run_id: int, payload: CandidateDecisionIn,
    doctor: User = Depends(require_doctor), db: Session = Depends(get_db),
):  # fmt: skip
    """Select an option for consideration (every listed check confirmed; a written reason unless 'No rule triggered') or
    reject it. A contraindicated option, or one with missing information, cannot be selected. No prescription is created."""
    patient, consultation = _open_consultation(db, doctor, patient_id, consultation_id)
    return governance.decide(
        db, doctor, patient, consultation, run_id, payload.group, payload.decision, payload.reason, payload.confirmed
    )


icd_router = APIRouter(prefix="/doctor/icd10", tags=["consultations"])


@icd_router.get("/search", response_model=IcdSearchOut)
@limiter.limit(AI_LIMIT)
def search_icd10(
    request: Request,
    q: str = Query(min_length=3, max_length=120),
    limit: int = Query(8, ge=1, le=20),
    doctor: User = Depends(require_doctor),
):
    """Codes for the words typed, from the official ICD-10-CM FY2027 table. No patient data is involved."""
    return IcdSearchOut(items=icd10.match(q, "condition", limit), note=diagnosis.CLASSIFIER["note"])
