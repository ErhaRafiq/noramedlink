"""Diagnosis identification and ICD-10-CM mapping (stage 3), and the doctor's confirmation.

No diagnosis classifier is installed in this app: the project uses pretrained models and fixed rules and trains
none of its own, and there is no validated symptom-to-disease knowledge base to stand one on. A made-up one would
be a made-up diagnosis. So the candidates here are *code matches for words that were reported*: each symptom the doctor stated, each condition the fixed rules read in the
observations and each model suggestion is matched to the ICD-10-CM table, with the evidence and how closely the words
match. They are not a differential diagnosis. The treating doctor confirms, rejects or searches for the diagnosis; only
a confirmed diagnosis goes on to the next stage. Too little input returns what to assess next instead.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from models import Consultation, ConsultationDiagnosis, ConsultationEvent, User
from services import audit
from services.consult import icd10

PER_ENTITY = 3
MAX_CANDIDATES = 15
CLASSIFIER = {
    "installed": False,
    "note": (
        "No diagnosis classifier is installed, so no differential diagnosis is offered. The codes below match words "
        "that were reported to the ICD-10-CM table; the match figure is how many of the words appear in the code's "
        "text, not the chance that the patient has the condition."
    ),
}


def _evidence(entity: dict[str, Any], match: dict[str, Any]) -> list[str]:
    if entity["type"] == "symptom" and entity.get("certainty") == "stated":
        extras = ", ".join(str(x) for x in (entity.get("duration"), entity.get("severity")) if x)
        said = f"The doctor entered the symptom “{entity['name']}”" + (f" ({extras})" if extras else "")
    elif entity.get("certainty") == "model suggestion":
        said = f"A language model suggested “{entity['name']}” (low confidence, to be checked)"
    else:
        said = f"“{entity['name']}” was read in the observations by fixed rules"
    return [said, f"ICD-10-CM text that matched: “{match['matched_text']}”"]


def generate(extraction: dict[str, Any]) -> dict[str, Any]:
    """Candidates for the words in an extraction, or what is still needed."""
    assessment = extraction["assessment"]
    if not assessment["sufficient"]:
        return {"candidates": [], "blocked": {"needs": assessment["needs"]}, "classifier": CLASSIFIER}
    candidates: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    for entity in extraction["entities"]:
        if entity["type"] not in ("symptom", "condition"):
            continue
        for match in icd10.match(entity["name"], "symptom" if entity["type"] == "symptom" else "condition", PER_ENTITY):
            if (entity["name"], match["code"]) in seen:
                continue
            seen.add((entity["name"], match["code"]))
            candidates.append(
                {
                    "entity_name": entity["name"],
                    "entity_kind": entity["type"],
                    "entity_certainty": entity.get("certainty"),
                    **{k: match[k] for k in ("code", "description", "words_found", "uncertainty", "matched_text")},
                    "evidence": _evidence(entity, match),
                }
            )
    return {"candidates": candidates[:MAX_CANDIDATES], "blocked": None, "classifier": CLASSIFIER}


def _event(db: Session, consultation: Consultation, actor: User, step: str, detail: dict[str, Any]) -> None:
    db.add(ConsultationEvent(consultation_id=consultation.id, actor_id=actor.id, step=step, detail=detail))


def replace_candidates(db: Session, consultation: Consultation, actor: User, generated: dict[str, Any]) -> None:
    """Earlier candidates are marked superseded (never deleted); the new ones are added. Decisions stay."""
    for row in consultation.diagnoses:
        if row.status == "candidate":
            row.status = "superseded"
    for item in generated["candidates"]:
        consultation.diagnoses.append(ConsultationDiagnosis(source="suggested", status="candidate", **item))
    _event(
        db, consultation, actor, "diagnosis_candidates",
        {"candidates": len(generated["candidates"]), "blocked": bool(generated["blocked"]), "classifier_installed": False},
    )  # fmt: skip


def _own_open(consultation: Consultation) -> None:
    if consultation.status != "draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This consultation is no longer open.")


def _row(consultation: Consultation, diagnosis_id: int) -> ConsultationDiagnosis:
    row = next((d for d in consultation.diagnoses if d.id == diagnosis_id), None)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This diagnosis does not exist.")
    return row


def _decide(
    db: Session, consultation: Consultation, doctor: User, row: ConsultationDiagnosis, outcome: str, note: str | None
) -> None:
    _own_open(consultation)
    if row.status != "candidate":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Only a candidate can be confirmed or rejected."
        )
    row.status, row.note = outcome, note
    row.decided_by_id, row.decided_at = doctor.id, datetime.now(UTC)
    _event(db, consultation, doctor, f"diagnosis_{outcome}", {"code": row.code, "source": row.source})
    audit.record(db, doctor, "consult.diagnosis", patient_id=consultation.patient_id, target_type="consultation",
                 target_id=consultation.id, detail=f"diagnosis {outcome}", commit=False)  # fmt: skip
    db.commit()


def confirm(db: Session, consultation: Consultation, doctor: User, diagnosis_id: int, note: str | None) -> None:
    _decide(db, consultation, doctor, _row(consultation, diagnosis_id), "confirmed", note)


def reject(db: Session, consultation: Consultation, doctor: User, diagnosis_id: int, note: str | None) -> None:
    _decide(db, consultation, doctor, _row(consultation, diagnosis_id), "rejected", note)


def add(db: Session, consultation: Consultation, doctor: User, code: str, note: str | None) -> ConsultationDiagnosis:
    """The doctor's own choice from the ICD-10-CM search: confirmed at once, because the doctor made it."""
    _own_open(consultation)
    record = icd10.get(code)
    if record is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="This is not an ICD-10-CM code.")
    if any(d.code == record["code"] and d.status == "confirmed" for d in consultation.diagnoses):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This diagnosis is already confirmed.")
    row = ConsultationDiagnosis(
        source="doctor_search", code=record["code"], description=record["description"], status="confirmed", note=note,
        evidence=["Chosen by the doctor from the ICD-10-CM search"], decided_by_id=doctor.id, decided_at=datetime.now(UTC),
    )  # fmt: skip
    consultation.diagnoses.append(row)
    _event(db, consultation, doctor, "diagnosis_confirmed", {"code": row.code, "source": row.source})
    audit.record(db, doctor, "consult.diagnosis", patient_id=consultation.patient_id, target_type="consultation",
                 target_id=consultation.id, detail="diagnosis confirmed", commit=False)  # fmt: skip
    db.commit()
    return row


def confirmed(consultation: Consultation) -> list[ConsultationDiagnosis]:
    return [d for d in consultation.diagnoses if d.status == "confirmed"]
