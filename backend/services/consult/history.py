"""Automatic patient history retrieval for a consultation (the doctor never re-enters what the record holds).

Reads, through the same gatherers the clinical summary and the medication check use (so the rules about what a
patient shares are applied once, in one place: blood pressure and sugar are left out while the patient does not share
them): structured diagnoses and conditions, medicines (active and stopped), allergies, every laboratory result with its
date and printed range, earlier consultation and prescription notes, and earlier treatment responses. Each item keeps
its source and date. What is missing or old is listed under `gaps`; nothing is filled in.

Cycle-tracker data is never read here.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy.orm import Session

from config import settings
from models import ClinicalSummary, Consultation, MedicineHistory, Prescription, User
from services import clock, health_record
from services.entity_certainty import is_model_suggestion
from services.icse.versions import gather
from services.mscie.context import build_context

KIDNEY_TESTS = ("eGFR", "Creatinine")
LIVER_TESTS = ("ALT", "AST", "Total Bilirubin")
OTHER_LAB_MAX_AGE_DAYS = 365  # app rule (demo): a result older than a year is shown as old; kidney uses config


def _days(then: str | None, today: date) -> int | None:
    try:
        return (today - date.fromisoformat(then)).days if then else None
    except ValueError:
        return None


def _labs(inputs: dict[str, Any], today: date) -> list[dict[str, Any]]:
    labs = []
    for source in inputs["sources"]:
        if source.get("kind") != "report":
            continue  # blood pressure and sugar entered in the app are vitals, not laboratory results
        when = source.get("date") or source.get("upload_date")
        for entity in source["entities"]:
            if entity.get("type") != "test_result" or is_model_suggestion(entity):
                continue
            age = _days(when, today)
            limit = settings.creatinine_max_age_days if entity.get("name") in KIDNEY_TESTS else OTHER_LAB_MAX_AGE_DAYS
            labs.append(
                {
                    "test": entity["name"],
                    "value": entity.get("value"),
                    "unit": entity.get("unit"),
                    "reference_range": entity.get("reference_range"),
                    "report_flag": entity.get("report_flag"),
                    "date": when,
                    "date_is_printed": bool(source.get("date")),
                    "source": source.get("title") or f"report {source['report_id']}",
                    "report_id": source["report_id"],
                    "outdated": age is not None and age > limit,
                }
            )
    labs.sort(key=lambda lab: (lab["date"] or "", lab["test"]), reverse=True)
    return labs


def _medicines(context, inputs: dict[str, Any], today: date) -> dict[str, list[dict[str, Any]]]:
    active = [
        {"name": m.label, "source": m.source, "date": m.ref.get("date"), "status": "active", "known": m.known}
        for m in context.medicines
    ]
    stopped = [
        {"name": p["generic"], "source": p["note"], "status": "side effect recorded" if p["problem"] else "stopped"}
        for p in context.previous
    ]
    for item in inputs["medications"]:
        if item.get("end_date") and item["end_date"] < today.isoformat():
            stopped.append({"name": item["name"], "source": item["list"], "date": item["end_date"], "status": "ended"})
    return {"active": active, "discontinued": stopped}


def _diagnoses(db: Session, patient: User, context) -> list[dict[str, Any]]:
    found = []
    for entry in health_record.active_entries(db, patient.id):
        if entry.kind in ("diagnosis", "chronic_condition"):
            found.append(
                {
                    "name": entry.name,
                    "kind": entry.kind,
                    "since": entry.since.isoformat() if entry.since else None,
                    "source": "health record (added by "
                    + ("the patient" if entry.added_by_role == "patient" else "a doctor")
                    + ")",
                    "status": entry.status,
                }
            )
    seen = {d["name"].lower() for d in found}
    for condition in context.conditions:  # as mentioned in reports
        if condition["name"].lower() not in seen:
            found.append(
                {
                    "name": condition["name"],
                    "kind": "mentioned in a report",
                    "source": condition["source"],
                    "status": "mentioned",
                }
            )
    return found


def _notes(db: Session, patient: User) -> list[dict[str, Any]]:
    notes = []
    for consultation in (
        db.query(Consultation)
        .filter(Consultation.patient_id == patient.id, Consultation.status == "completed")
        .order_by(Consultation.created_at.desc())
        .limit(10)
        .all()
    ):
        notes.append(
            {
                "kind": "consultation",
                "id": consultation.id,
                "date": consultation.completed_at.date().isoformat() if consultation.completed_at else None,
                "doctor": consultation.doctor_name,
                "text": consultation.observations or "",
            }
        )
    for prescription in (
        db.query(Prescription)
        .filter(
            Prescription.patient_id == patient.id, Prescription.status == "confirmed", Prescription.notes.isnot(None)
        )
        .order_by(Prescription.created_at.desc())
        .limit(10)
        .all()
    ):
        notes.append(
            {
                "kind": "prescription note",
                "id": prescription.id,
                "date": prescription.created_at.date().isoformat() if prescription.created_at else None,
                "doctor": prescription.doctor_name,
                "text": prescription.notes or "",
            }
        )
    notes.sort(key=lambda n: n["date"] or "", reverse=True)
    return notes


def _outcomes(db: Session, patient: User) -> list[dict[str, Any]]:
    """What the record says about earlier treatment: a side effect, an end date. Continued use is not success."""
    out = []
    for row in db.query(MedicineHistory).filter(MedicineHistory.patient_id == patient.id).all():
        if (row.side_effects or "").strip():
            out.append(
                {"medicine": row.medicine_name, "outcome": "side effect recorded", "detail": row.side_effects.strip()}
            )
        elif row.end_date is not None:
            out.append(
                {"medicine": row.medicine_name, "outcome": "ended", "detail": f"ended {row.end_date.isoformat()}"}
            )
    return out


def _gaps(history: dict[str, Any]) -> list[dict[str, str]]:
    gaps = []
    labs = history["labs"]
    latest = {}
    for lab in labs:
        latest.setdefault(lab["test"], lab)

    def missing(code: str, text: str) -> None:
        gaps.append({"code": code, "text": text})

    if history["allergy_status"] == "not_recorded":
        missing(
            "allergies_not_recorded",
            "Allergies are not recorded. Ask the patient; this is not the same as no allergies.",
        )
    if not history["diagnoses"]:
        missing("no_diagnoses", "No previous diagnoses or long-term conditions are recorded.")
    if not labs:
        missing("no_labs", "No laboratory results are on file.")
    for names, label, code in (
        (KIDNEY_TESTS, "kidney function (eGFR or creatinine)", "kidney"),
        (LIVER_TESTS, "liver function (ALT, AST or bilirubin)", "liver"),
    ):
        found = [latest[n] for n in names if n in latest]
        if not found:
            missing(f"no_{code}_result", f"No {label} result is on file.")
        elif all(f["outdated"] for f in found):
            missing(
                f"{code}_outdated",
                f"The latest {label} result is old ({max(f['date'] or '' for f in found) or 'undated'}).",
            )
    if history["demographics"]["pregnancy"] == "not_recorded" and history["demographics"]["sex"] == "female":
        missing("pregnancy_not_recorded", "Pregnancy status is not recorded.")
    if history["demographics"]["weight"] is None:
        missing("no_weight", "No weight is recorded; weight-based dose checks cannot run.")
    elif not history["demographics"]["weight"].get("current"):
        missing("weight_outdated", f"The latest weight is old ({history['demographics']['weight']['date']}).")
    if not history["medicines"]["active"] and not history["medicines"]["discontinued"]:
        missing("no_medicines", "No medicines are recorded, current or past. Confirm with the patient.")
    if history["unreadable_reports"]:
        missing(
            "unreadable_reports",
            f"{len(history['unreadable_reports'])} uploaded report(s) could not be read and are not included.",
        )
    return gaps


def retrieve(db: Session, patient: User, today: date | None = None) -> dict[str, Any]:
    """The patient's history as structured data, each item with its source and date, plus what is missing."""
    today = today or clock.today()
    inputs = gather(db, patient)
    context = build_context(db, patient, today, inputs)
    history = {
        "retrieved_on": today.isoformat(),
        "demographics": {
            "age": context.age,
            "sex": context.sex,
            "pregnancy": context.pregnancy,
            "weight": context.weight,
        },
        "diagnoses": _diagnoses(db, patient, context),
        "medicines": _medicines(context, inputs, today),
        "allergies": [{"name": a["name"], "source": a["source"]} for a in context.allergies],
        "allergy_status": context.allergy_status,
        "labs": _labs(inputs, today),
        "notes": _notes(db, patient),
        "treatment_responses": _outcomes(db, patient),
        "latest_summary_version": (
            db.query(ClinicalSummary.version)
            .filter(ClinicalSummary.patient_id == patient.id, ClinicalSummary.is_current.is_(True))
            .scalar()
        ),
        "blood_pressure_and_sugar_shared": inputs["vitals_shared"],
        "unreadable_reports": inputs["unreadable"],
    }
    history["gaps"] = _gaps(history)
    return history


def patient_context(
    history: dict[str, Any], symptoms: list[dict[str, Any]], observations: str | None, findings: dict[str, Any]
) -> dict[str, Any]:
    """The history combined with what the doctor entered now. Historical items keep their source, date and status;
    what is new is marked as entered in this consultation, never merged into the history."""
    return {
        "demographics": history["demographics"],
        "current": {
            "symptoms": symptoms,
            "observations": observations,
            "findings": findings,
            "entered": "this consultation",
        },
        "history": {
            k: history[k]
            for k in ("diagnoses", "medicines", "allergies", "allergy_status", "labs", "notes", "treatment_responses")
        },
        "gaps": history["gaps"],
    }
