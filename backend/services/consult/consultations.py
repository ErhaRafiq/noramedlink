"""Opening a consultation: retrieve the history, build the context, read the new symptoms, log each step."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from models import Consultation, ConsultationEvent, User
from services import audit
from services.consult import diagnosis, extraction
from services.consult import history as history_service

NOTE = (
    "Decision support for the treating doctor, who decides. Built from the patient's record and what you entered; "
    "nothing here is a diagnosis or a prescription. Missing information is shown as missing, never as normal."
)


def _event(db: Session, consultation: Consultation, actor: User | None, step: str, detail: dict[str, Any]) -> None:
    db.add(
        ConsultationEvent(
            consultation_id=consultation.id, actor_id=actor.id if actor else None, step=step, detail=detail
        )
    )


def _findings(data: dict[str, Any]) -> dict[str, Any]:
    return {
        "examination": data["findings"]["examination"],
        "vitals": {k: v for k, v in data["findings"]["vitals"].items() if v is not None},
    }


def create(db: Session, doctor: User, patient: User, payload) -> Consultation:
    data = payload.model_dump(exclude_none=False)
    symptoms = list(data["symptoms"])
    findings = _findings(data)
    history = history_service.retrieve(db, patient)
    read = extraction.extract(patient, symptoms, data["observations"])
    consultation = Consultation(
        patient_id=patient.id,
        doctor_id=doctor.id,
        doctor_name=doctor.full_name,
        status="draft",
        symptoms=symptoms,
        observations=data["observations"],
        findings=findings,
        history_snapshot=history,
        extraction=read,
    )
    db.add(consultation)
    db.flush()
    _event(db, consultation, doctor, "history_retrieved", {
        "diagnoses": len(history["diagnoses"]), "active_medicines": len(history["medicines"]["active"]),
        "discontinued_medicines": len(history["medicines"]["discontinued"]), "allergies": len(history["allergies"]),
        "labs": len(history["labs"]), "notes": len(history["notes"]), "gaps": [g["code"] for g in history["gaps"]],
    })  # fmt: skip
    _event(db, consultation, doctor, "entities_extracted", {
        "entities": len(read["entities"]), "model_source": read["model"].get("source"),
        "sufficient": read["assessment"]["sufficient"], "needs": len(read["assessment"]["needs"]),
    })  # fmt: skip
    diagnosis.replace_candidates(db, consultation, doctor, diagnosis.generate(read))
    audit.record(db, doctor, "consult.create", patient_id=patient.id, target_type="consultation",
                 target_id=consultation.id, detail="consultation started", commit=False)  # fmt: skip
    db.commit()
    db.refresh(consultation)
    return consultation


def context_of(consultation: Consultation) -> dict[str, Any]:
    return history_service.patient_context(
        consultation.history_snapshot, consultation.symptoms, consultation.observations, consultation.findings
    )


def update(db: Session, doctor: User, patient: User, consultation: Consultation, payload) -> Consultation:
    """New or corrected symptoms and observations on an open consultation: read again, candidates replaced (the old
    ones are kept as superseded). The history stays as it was retrieved. Doctor decisions already made are not touched."""
    if consultation.status != "draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This consultation is no longer open.")
    data = payload.model_dump(exclude_none=False)
    consultation.symptoms = list(data["symptoms"])
    consultation.observations = data["observations"]
    consultation.findings = _findings(data)
    consultation.extraction = extraction.extract(patient, consultation.symptoms, consultation.observations)
    _event(db, consultation, doctor, "inputs_updated", {
        "symptoms": len(consultation.symptoms), "sufficient": consultation.extraction["assessment"]["sufficient"],
    })  # fmt: skip
    diagnosis.replace_candidates(db, consultation, doctor, diagnosis.generate(consultation.extraction))
    db.commit()
    db.refresh(consultation)
    return consultation
