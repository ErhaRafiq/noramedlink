"""The patient context MSCIE checks against, built from the record (Module 3 reads it).

- Current medicines: the latest report's medicine list (not marked stopped), the medication
  schedule and medicine history entered in the app (not ended), and confirmed prescriptions.
- Previous responses: medicines stopped in reports, and medicine history with an end date or a side
  effect recorded.
- Conditions and allergies as mentioned in reports (not negated, not family history), and the active
  allergies, diagnoses and long-term conditions on the structured health record (entered by the patient
  or a doctor; the check uses those it recognises).
- The latest usable eGFR, potassium and creatinine, with their date and report.

Built from identity-free text (Module 3's reader); nothing here is written to the record.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy.orm import Session

from models import MedicineHistory, Prescription, User
from services import body_measurements, body_record, clock, health_record, knowledge, pregnancy
from services.entity_certainty import is_model_suggestion
from services.icse.versions import gather
from services.lab_rules import assess
from services.mscie.engine import Med, PatientContext, resolve

LAB_TESTS = ("eGFR", "Potassium", "Creatinine")


def _report_label(source: dict) -> str:
    title = source.get("title") or f"report {source['report_id']}"
    return f"{title}, {source['date']}" if source.get("date") else title


def build_context(db: Session, patient: User, today: date | None = None, inputs: dict | None = None) -> PatientContext:
    """`inputs` is what `gather` returned, when the caller already has it (the record is then read once)."""
    today = today or clock.today()
    inputs = inputs if inputs is not None else gather(db, patient)
    sources = inputs["sources"]  # oldest first
    context = PatientContext()

    # Latest report that lists medicines: its ongoing medicines (same rule as the clinical summary).
    for source in reversed(sources):
        listed = [
            e for e in source["entities"]
            if e.get("type") == "medication" and not is_model_suggestion(e) and not e.get("negated")
        ]  # fmt: skip
        if listed:
            for entity in listed:
                if entity.get("status") == "stopped":
                    context.previous.append(
                        {
                            "generic": entity["name"],
                            "problem": True,
                            "note": f"marked stopped in {_report_label(source)}",
                        }
                    )
                else:
                    ref = {"report_id": source["report_id"], "date": source.get("date")}
                    context.medicines.append(resolve(entity["name"], "latest report's medicine list", ref))
            break

    for item in inputs["medications"]:
        if item.get("end_date") and item["end_date"] < today.isoformat():
            continue
        context.medicines.append(resolve(item["name"], f"{item['list']} (entered in the app)"))
    for history in db.query(MedicineHistory).filter(MedicineHistory.patient_id == patient.id).all():
        info = knowledge.resolve_medication(history.medicine_name)
        if info is None:
            continue
        problem = bool((history.side_effects or "").strip())
        ended = history.end_date is not None and history.end_date < today
        if problem or ended:
            note = f"side effect recorded: {history.side_effects.strip()}" if problem else f"ended {history.end_date}"
            for generic in info.generics:
                context.previous.append({"generic": generic, "problem": problem, "note": note})
    prescriptions = (
        db.query(Prescription)
        .filter(Prescription.patient_id == patient.id, Prescription.status == "confirmed")
        .order_by(Prescription.created_at.desc())
        .all()
    )
    for prescription in prescriptions:
        for item in prescription.items:
            when = prescription.created_at.date().isoformat() if prescription.created_at else None
            context.medicines.append(
                resolve(item.medicine, f"prescribed by {prescription.doctor_name}", {"date": when})
            )

    # De-duplicate medicines by what they are (a brand and its generic are one medicine).
    unique: dict[tuple, Med] = {}
    for med in context.medicines:
        unique.setdefault(med.generics or (med.name.lower(),), med)
    context.medicines = list(unique.values())

    for source in sources:
        for entity in source["entities"]:
            kind = entity.get("type")
            if is_model_suggestion(entity):
                continue
            if kind == "condition" and entity.get("negated") is False:
                if all(c["name"] != entity["name"] for c in context.conditions):
                    context.conditions.append({"name": entity["name"], "source": _report_label(source)})
            elif kind == "allergy":
                info = knowledge.resolve_medication(entity["name"])
                context.allergies.append(
                    {
                        "name": entity["name"],
                        "generics": list(info.generics) if info else [],
                        "classes": list(entity.get("allergen_classes") or (info.classes if info else ())),
                        "source": _report_label(source),
                    }
                )
            elif kind == "allergy_status" and context.allergy_status == "not_recorded":
                context.allergy_status = "none_recorded"
            elif kind == "test_result" and entity.get("name") in LAB_TESTS:
                assessment = assess(entity)
                if assessment and assessment.value is not None and not assessment.problem:
                    context.labs[entity["name"]] = {  # sources run oldest first: the latest wins
                        "value": round(float(assessment.value), 2),
                        "unit": assessment.unit,
                        "date": source.get("date"),
                        "source": _report_label(source),
                    }
    _add_structured_entries(db, patient, context)
    context.pregnancy = pregnancy.state_for(patient.patient_profile, today).status
    _add_body(db, patient, context, today)
    if context.allergies:
        context.allergy_status = "listed"
    return context


def _add_body(db: Session, patient: User, context: PatientContext, today: date) -> None:
    """Age, sex and the latest recorded weight (with its date and who entered it). A weight is only ever one the
    record holds; `current` says whether it is recent enough to dose by (an app rule (demo), set in config.py)."""
    profile = patient.patient_profile
    if profile is not None:
        born = profile.date_of_birth
        context.age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
        context.age_months = (today.year - born.year) * 12 + today.month - born.month - (today.day < born.day)
        context.sex = body_measurements.sex_for_formula(profile.gender)
    latest = body_measurements.latest(body_measurements.readings(body_record.rows_for(db, patient.id), "weight_kg"))
    if latest is not None:
        context.weight = {
            "value": latest.value,
            "date": latest.measured_on.isoformat(),
            "entered_by": "the patient" if latest.added_by_role == "patient" else "a doctor",
            "current": body_measurements.weight_is_current(latest.measured_on, context.age, today),
            "max_age_days": body_measurements.weight_max_age_days(context.age),
        }


def _entry_source(entry) -> str:
    who = "you" if entry.added_by_role == "patient" else "a doctor"
    return f"health record (added by {who})"


def _add_structured_entries(db: Session, patient: User, context: PatientContext) -> None:
    """The patient's own list of allergies and conditions. An entry the knowledge base cannot read is not
    guessed at: it stays on the record but the check cannot use it (the record page says so)."""
    for entry in health_record.active_entries(db, patient.id):
        if entry.kind == "family_history":
            continue  # a relative's condition is not the patient's: it never reaches the safety check
        if entry.kind == "allergy":
            key = " ".join(entry.name.lower().split())
            info = knowledge.resolve_medication(key)
            classes = list(knowledge.allergy_classes().get(key) or (info.classes if info else ()))
            if info is None and not classes:
                continue
            if any(a["name"].lower() == key for a in context.allergies):
                continue
            context.allergies.append(
                {
                    "name": entry.name,
                    "generics": list(info.generics) if info else [],
                    "classes": classes,
                    "source": _entry_source(entry),
                }
            )
        else:
            name = health_record.canonical_condition(entry.name)
            if health_record.recognised(entry.kind, entry.name) and all(c["name"] != name for c in context.conditions):
                context.conditions.append({"name": name, "source": _entry_source(entry)})


def _creatinine_clearance(context: PatientContext) -> dict[str, Any]:
    """Cockcroft-Gault next to eGFR, for information only: it never raises or changes an alert (renal rules use
    eGFR). With a missing input it names what is missing."""
    creatinine = context.labs.get("Creatinine")
    weight = (
        body_measurements.Reading(context.weight["value"], date.fromisoformat(context.weight["date"]))
        if context.weight
        else None
    )
    result = body_measurements.creatinine_clearance(
        age=context.age,
        gender=context.sex,
        weight=weight,
        creatinine_mg_dl=creatinine["value"] if creatinine else None,
        creatinine_date=date.fromisoformat(creatinine["date"]) if creatinine and creatinine.get("date") else None,
    )
    return {"value": result.value, "missing": result.missing, "inputs": result.inputs, "note": result.note}


def context_summary(context: PatientContext) -> dict[str, Any]:
    """The context as the physician sees it next to the alerts (FE-5: what the check used)."""
    return {
        "medicines": [
            {"name": m.label, "known": m.known, "source": m.source, "date": m.ref.get("date")}
            for m in context.medicines
        ],
        "conditions": context.conditions,
        "allergies": [{"name": a["name"], "source": a["source"]} for a in context.allergies],
        "allergy_status": context.allergy_status,
        "labs": [{"test": test, **lab} for test, lab in context.labs.items()],
        "previous": context.previous,
        "pregnancy": context.pregnancy,
        "age": context.age,
        "weight": context.weight,
        "creatinine_clearance": _creatinine_clearance(context),
    }
