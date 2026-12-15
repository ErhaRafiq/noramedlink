"""Running the medicine-options rules for a consultation and recording what the doctor decides (governance).

What this layer guarantees (each is checked by a test):
- Human confirmation: options are only generated for a diagnosis the treating doctor has confirmed, and each option is
  only "selected for consideration" by that doctor, who must confirm every check the option lists.
- Mandatory review: every option carries `mandatory_review`; one that is not "No rule triggered" needs a written reason;
  one with a contraindication detected cannot be selected at all; one with missing information cannot be selected.
- Decision log: every run is a row (`consultation_candidate_runs`, kept exactly as shown) and every decision is an
  append-only `consultation_events` row plus an audit-log row.
- No automatic prescribing: nothing here creates a `Prescription`. Prescribing stays in the prescription form, which
  checks the medicine again and asks for a written reason on a high-risk alert.
- Traceability: every option carries its source organisation, document, section, date, link and quote.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from models import Consultation, ConsultationCandidateRun, ConsultationDiagnosis, ConsultationEvent, User
from services import audit, clock
from services.consult import candidates, safety
from services.mscie.context import build_context

MIN_REASON = 20
POLICY = [
    "Options are for the treating doctor to consider. Nothing is prescribed from this screen.",
    "Options are made only for a diagnosis you have confirmed.",
    "An option with a contraindication detected cannot be selected.",
    "An option with missing information cannot be selected until the information is entered or recorded.",
    f"Selecting an option needs each listed check confirmed by you, and a written reason (at least {MIN_REASON} characters) "
    "unless its status is 'No rule triggered'.",
    "Only the latest run can be decided on. Every run and every decision is logged.",
    "To prescribe, use the prescription form: it checks the medicine again and asks for a written reason on a high-risk alert.",
]
NEXT_STEP = (
    "Nothing has been prescribed. Prescribing is a separate step in the prescription form, which re-checks the medicine "
    "and asks for a written reason on a high-risk alert."
)


def _event(db: Session, consultation: Consultation, actor: User, step: str, detail: dict[str, Any]) -> None:
    db.add(ConsultationEvent(consultation_id=consultation.id, actor_id=actor.id, step=step, detail=detail))


def _confirmed_diagnosis(consultation: Consultation, diagnosis_id: int) -> ConsultationDiagnosis:
    row = next((d for d in consultation.diagnoses if d.id == diagnosis_id), None)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This diagnosis does not exist.")
    if row.status != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Medicine options are made only for a diagnosis you have confirmed.",
        )
    return row


def _latest(db: Session, consultation: Consultation) -> ConsultationCandidateRun | None:
    return (
        db.query(ConsultationCandidateRun)
        .filter(ConsultationCandidateRun.consultation_id == consultation.id)
        .order_by(ConsultationCandidateRun.run_no.desc())
        .first()
    )


def _decisions(consultation: Consultation, run: ConsultationCandidateRun) -> dict[str, dict[str, Any]]:
    """The latest decision per option of this run, from the append-only log."""
    latest: dict[str, dict[str, Any]] = {}
    for event in consultation.events:  # oldest first
        if event.step == "candidate_decision" and event.detail.get("run_id") == run.id:
            latest[event.detail["group"]] = {**event.detail, "decided_at": event.created_at.isoformat()}
    return latest


def view(consultation: Consultation, run: ConsultationCandidateRun, current: bool) -> dict[str, Any]:
    return {
        "id": run.id, "run_no": run.run_no, "consultation_id": run.consultation_id, "diagnosis_id": run.diagnosis_id,
        "code": run.code, "created_at": run.created_at, "assessment": run.assessment, "kb_version": run.kb_version,
        "outcome": run.outcome, "result": run.result, "decisions": list(_decisions(consultation, run).values()),
        "current": current, "policy": POLICY, "next_step": NEXT_STEP,
    }  # fmt: skip


def generate(
    db: Session, doctor: User, patient: User, consultation: Consultation, diagnosis_id: int, assessment: dict[str, Any]
) -> dict[str, Any]:
    if consultation.status != "draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This consultation is no longer open.")
    diagnosis = _confirmed_diagnosis(consultation, diagnosis_id)
    context = build_context(db, patient)
    result = candidates.run(context, diagnosis.code, assessment, clock.today())
    previous = _latest(db, consultation)
    run = ConsultationCandidateRun(
        consultation_id=consultation.id, diagnosis_id=diagnosis.id, run_no=(previous.run_no + 1) if previous else 1,
        created_by_id=doctor.id, kb_version=result["kb"]["version"], code=diagnosis.code,
        assessment=assessment, outcome=result["outcome"], result=result,
    )  # fmt: skip
    db.add(run)
    db.flush()
    _event(db, consultation, doctor, "candidates_generated", {
        "run_id": run.id, "run_no": run.run_no, "code": diagnosis.code, "outcome": result["outcome"],
        "candidates": len(result["candidates"]), "blocked": len(result["blocked"]),
        "needs_information": len(result["needs_information"]), "kb_version": run.kb_version,
        "gates": [g["id"] for g in result["gates"]],
    })  # fmt: skip
    audit.record(db, doctor, "consult.candidates", patient_id=patient.id, target_type="consultation",
                 target_id=consultation.id, detail="medicine options generated", commit=False)  # fmt: skip
    db.commit()
    db.refresh(consultation)
    return view(consultation, run, current=True)


def latest_view(db: Session, consultation: Consultation) -> dict[str, Any] | None:
    run = _latest(db, consultation)
    return view(consultation, run, current=True) if run else None


def decide(
    db: Session, doctor: User, patient: User, consultation: Consultation, run_id: int, group: str, decision: str,
    reason: str | None, confirmed: list[str],
) -> dict[str, Any]:  # fmt: skip
    if consultation.status != "draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This consultation is no longer open.")
    run = (
        db.query(ConsultationCandidateRun)
        .filter(ConsultationCandidateRun.id == run_id, ConsultationCandidateRun.consultation_id == consultation.id)
        .first()
    )
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This run does not exist.")
    latest = _latest(db, consultation)
    if latest is None or latest.id != run.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="A newer run exists: decide on the latest one."
        )
    result = run.result
    option = next((c for c in result["candidates"] if c["group"] == group), None)
    if option is None:
        if any(c["group"] == group for c in result["blocked"]):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A contraindication was detected for this option, so it cannot be selected.",
            )
        if any(c["group"] == group for c in result["needs_information"]):
            if decision == "select":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Information is missing for this option. Enter or record it and run again.",
                )
            option = next(c for c in result["needs_information"] if c["group"] == group)
        else:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This option is not in this run.")
    reason = (reason or "").strip()
    if decision == "select":
        if option["safety"]["blocked"]:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This option cannot be selected.")
        missing_checks = [c for c in option["doctor_confirms"] if c not in confirmed]
        if missing_checks:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Confirm each listed check first: " + "; ".join(missing_checks),
            )
        if option["safety"]["status"] != safety.CLEAR and len(reason) < MIN_REASON:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"This option's status is '{option['safety']['label']}': write why you are selecting it "
                f"(at least {MIN_REASON} characters).",
            )
    _event(db, consultation, doctor, "candidate_decision", {
        "run_id": run.id, "group": group, "name": option["name"], "decision": decision, "reason": reason or None,
        "safety_status": option["safety"]["status"], "confirmed_checks": confirmed if decision == "select" else [],
        "decided_at_utc": datetime.now(UTC).isoformat(),
    })  # fmt: skip
    audit.record(db, doctor, "consult.candidate_decision", patient_id=patient.id, target_type="consultation",
                 target_id=consultation.id, detail=f"option {'selected' if decision == 'select' else 'rejected'}",
                 commit=False)  # fmt: skip
    db.commit()
    db.refresh(consultation)
    return view(consultation, run, current=True)
