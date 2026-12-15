"""Symptom and clinical entity extraction for a consultation (stage 2 of the decision-support pipeline).

What the doctor typed as a symptom is a stated finding. Free text (observations) is read by the same fixed rules the
report reader uses; BioBERT adds suggestions on top, labelled "model suggestion" with low confidence and never used as a
finding. The text goes through identifier removal first. Nothing here names a diagnosis: that is a later step, and the
doctor confirms it.

If what the doctor entered is too thin to go on (no symptom, or a symptom with no duration or severity) the result says
what to assess next (`needs`) instead of letting later steps work from a guess.
"""

from __future__ import annotations

import asyncio
from typing import Any

from models import User
from services.biobert_service import extract_medical_entities
from services.entity_certainty import SUGGESTION_CERTAINTY, is_model_suggestion
from services.icse.entities import extract_entities
from services.privacy import patient_identity_patterns, redact_identifiers

SEVERITIES = ("mild", "moderate", "severe")
TYPE_FOR_LABEL = {"Symptom": "symptom", "Disease": "condition", "Medicine": "medication", "Lab Value": "test_result"}


def _stated(symptoms: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "type": "symptom",
            "name": " ".join(s["text"].lower().split()),
            "duration": s.get("duration"),
            "severity": s.get("severity"),
            "method": "entered by the doctor",
            "certainty": "stated",
        }
        for s in symptoms
    ]


def _suggestions(text: str, known: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if not text.strip():
        return [], {"source": "none", "warning": None}
    try:
        entities, meta = asyncio.run(extract_medical_entities(text))
    except RuntimeError as exc:  # a loop is already running in this thread: say so, never guess
        return [], {"source": "unavailable", "warning": str(exc)}
    names = {(e["type"], e["name"].lower()) for e in known}
    out = []
    for item in entities:
        kind = TYPE_FOR_LABEL.get(item.get("label"))
        name = " ".join(str(item.get("text") or "").lower().split())
        if kind is None or not name or (kind, name) in names:
            continue
        out.append(
            {
                "type": kind,
                "name": name,
                "method": "biobert" if meta.get("source") == "biobert" else "rules",
                "certainty": SUGGESTION_CERTAINTY,
                "confidence": round(min(float(item.get("confidence") or 0), 1.0) * 0.5, 3),
            }
        )
    return out, {"source": meta.get("source"), "model": meta.get("model"), "warning": meta.get("warning")}


def sufficiency(entities: list[dict[str, Any]]) -> dict[str, Any]:
    stated = [e for e in entities if e["type"] == "symptom" and e.get("certainty") == "stated"]
    needs = []
    if not stated:
        needs.append("Enter at least one symptom the patient reports now.")
    for symptom in stated:
        if not symptom.get("duration"):
            needs.append(f"How long has the patient had “{symptom['name']}”?")
        if symptom.get("severity") not in SEVERITIES:
            needs.append(f"How severe is “{symptom['name']}” (mild, moderate or severe)?")
    return {"sufficient": not needs, "needs": needs}


def extract(patient: User, symptoms: list[dict[str, Any]], observations: str | None) -> dict[str, Any]:
    text = redact_identifiers(observations or "", patient_identity_patterns(patient))
    stated = _stated(symptoms)
    rules = [
        {**e, "certainty": "read by rules"}
        for e in extract_entities(text)
        if e.get("type") in ("condition", "medication", "allergy", "test_result") and not is_model_suggestion(e)
    ]
    suggestions, model = _suggestions(text, [*stated, *rules])
    entities = [*stated, *rules, *suggestions]
    return {
        "entities": entities,
        "model": model,
        "assessment": sufficiency(entities),
        "note": "Entities from the model are suggestions for the doctor to check, not findings. No diagnosis has been made.",
    }
