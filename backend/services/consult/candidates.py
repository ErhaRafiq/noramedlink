"""Candidate options for a confirmed diagnosis (stages 4 to 6, the part with no database).

`run()` takes the patient's record as the medication check reads it (`PatientContext`), the confirmed ICD-10-CM code and
what the doctor entered for this visit (the assessment), and returns an outcome:

  candidates           one or more options, each with its source, eligibility, safety status and ranking factors
  no_candidate         the guideline says not to offer a medicine (for example a low sore throat score)
  refer                the guideline sends this presentation elsewhere (hospital, specialist, another guideline)
  outside_pathway      the demonstration does not cover this patient (for example pregnancy for a UTI)
  needs_information    options exist but the record and the entries cannot yet say whether they fit
  unsupported_diagnosis  the code belongs to none of the six pathways

Every one of these is a normal, valid result. A diagnosis does not always lead to a medicine.
Nothing here writes a prescription: a candidate is a suggestion for the treating doctor to consider.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from services.mscie import engine
from services.mscie.engine import PatientContext, Proposed

from . import drap_registry, pathways, ranking, safety
from .rules import MET, NOT_MET, UNKNOWN, Patient

TIER_ORDER = {"first_line": 0, "alternative": 1, "second_line": 2, "consider": 3}
DISCLAIMER = (
    "Decision support for the treating doctor, who decides. Not a prescription and not a diagnosis. "
    "The knowledge base is a demonstration built from the cited guideline texts: it is not clinically reviewed and not an "
    "approved formulary. Advisory only: verify with a clinician."
)


def _source(row: dict[str, Any]) -> dict[str, str]:
    return {
        "role": row["role"],
        "organisation": row["source_org"],
        "title": row["source_title"],
        "reference": row["source_ref"],
        "date": row["source_date"],
        "url": row["source_url"],
        "quote": row["source_quote"],
        "tier": row["tier"],
        "review_status": row["review_status"],
    }


def _gate_view(gate: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": gate["gate_id"], "outcome": gate["outcome"], "message": gate["message"],
        "source": {"organisation": gate["source_org"], "title": gate["source_title"], "reference": gate["source_ref"],
                   "date": gate["source_date"], "url": gate["source_url"], "quote": gate["source_quote"]},
    }  # fmt: skip


def _gate_fires(patient: Patient, gate: dict[str, Any]) -> bool:
    if any(patient.evaluate(token)[0] != MET for token in gate["when"]):
        return False
    return not gate["when_any"] or any(patient.evaluate(token)[0] == MET for token in gate["when_any"])


def _path_state(patient: Patient, row: dict[str, Any]) -> dict[str, Any]:
    """Eligibility of one way to qualify: eligible, excluded, not_applicable or unknown, with the reasons."""
    required = patient.check_all(row["requires"])
    excluded = patient.check_all(row["excludes"])
    if excluded[MET]:
        state = "excluded"
    elif required[NOT_MET]:
        state = "not_applicable"
    elif required[UNKNOWN] or excluded[UNKNOWN]:
        state = "unknown"
    else:
        state = "eligible"
    return {"row": row, "state": state, "required": required, "excluded": excluded}


def _metformin_blocked(context: PatientContext) -> bool:
    med = engine.resolve("metformin", "contraindication check")
    alerts = engine.check_item(med, Proposed(medicine="metformin"), list(context.medicines), context)
    return any(
        a["severity"] == "contraindicated" and a["kind"] in ("contraindication", "allergy", "previous_response")
        for a in alerts
    )


def _candidate(
    group: str, rows: list[dict[str, Any]], states: list[dict[str, Any]], context: PatientContext, today: date
) -> dict[str, Any] | None:
    """One group of the pathway as a candidate, or None when it simply does not fit this patient."""
    eligible = [s for s in states if s["state"] == "eligible"]
    primary = rows[0]
    listings = [r for r in rows if r["role"] == "listing"]
    exclusion_rows = [r for r in rows if r["role"] == "exclusion_source"]
    base = {
        "group": group, "name": primary["medicine"], "kind": primary["kind"], "components": primary["components"],
        "icd10": primary["icd10"], "mandatory_review": True,
    }  # fmt: skip
    if eligible:
        best = min(eligible, key=lambda s: TIER_ORDER[s["row"]["tier_class"]])
        row = best["row"]
        supporting = [_source(s["row"]) for s in eligible] + [_source(r) for r in listings]
        return {
            **base,
            "name": row["medicine"], "kind": row["kind"], "components": row["components"],
            "eligibility": "eligible",
            "tier": row["tier"], "tier_class": row["tier_class"],
            "why": [f"{item['token']}: {item['reason']}" for item in best["required"][MET]],
            "missing": [],
            "doctor_confirms": row["doctor_confirms"],
            "drap": drap_registry.lookup(row["medicine"], row["components"]),
            "sources": supporting,
            "safety": safety.check(row, context, today),
        }  # fmt: skip
    unknown = [s for s in states if s["state"] == "unknown"]
    if unknown:
        # The closest path: the one with the fewest unknowns.
        best = min(unknown, key=lambda s: len(s["required"][UNKNOWN]) + len(s["excluded"][UNKNOWN]))
        row = best["row"]
        missing = [i["reason"] for i in best["required"][UNKNOWN] + best["excluded"][UNKNOWN]]
        return {
            **base,
            "name": row["medicine"], "kind": row["kind"], "components": row["components"],
            "eligibility": "insufficient_information",
            "tier": row["tier"], "tier_class": row["tier_class"],
            "why": [f"{item['token']}: {item['reason']}" for item in best["required"][MET]],
            "missing": missing,
            "doctor_confirms": row["doctor_confirms"],
            "drap": drap_registry.lookup(row["medicine"], row["components"]),
            "sources": [_source(row), *(_source(r) for r in listings)],
            "safety": {"status": safety.INSUFFICIENT, "label": safety.LABELS[safety.INSUFFICIENT], "blocked": False, "alerts": [],
                       "checked": [], "not_checked": [], "missing": missing, "expected_checks": 0,
                       "notes": ["The safety check runs once the missing information is entered or recorded."]},
        }  # fmt: skip
    excluded = [s for s in states if s["state"] == "excluded"]
    if excluded:
        best = excluded[0]
        row = best["row"]
        return {
            **base,
            "name": row["medicine"], "kind": row["kind"], "components": row["components"],
            "eligibility": "excluded",
            "reasons": [f"{i['token']}: {i['reason']}" for i in best["excluded"][MET]],
            "sources": [_source(row), *(_source(r) for r in exclusion_rows)],
        }  # fmt: skip
    return None


def _no_result(
    outcome: str, message: str, gates: list[dict[str, Any]], pathway: dict[str, Any] | None, code: str, skipped: int = 0
) -> dict[str, Any]:
    return {
        "outcome": outcome, "message": message, "code": code,
        "pathway": {"id": pathway["pathway"], "title": pathway["title"], "population": pathway["population"],
                    "guideline": pathway["guideline"]} if pathway else None,
        "gates": [_gate_view(g) for g in gates], "notes": [], "candidates": [], "blocked": [], "needs_information": [], "not_offered": [],
        "skipped_groups": skipped,
        "kb": {"version": pathways.KB_VERSION, "notice": pathways.DEMO_NOTICE},
        "ranking_note": ranking.NOTE, "disclaimer": DISCLAIMER, "creates_prescription": False,
    }  # fmt: skip


def run(context: PatientContext, code: str, assessment: dict[str, Any], today: date) -> dict[str, Any]:
    pathway = pathways.pathway_for(code)
    if pathway is None:
        return _no_result(
            "unsupported_diagnosis",
            f"{code} is not one of the diagnoses this demonstration covers (primary hypertension, type 2 diabetes, "
            "uncomplicated lower urinary tract infection in women, acute sore throat, uninvestigated dyspepsia and "
            "Helicobacter pylori-positive dyspepsia). No medicine options are suggested.",
            [], None, code,
        )  # fmt: skip
    patient = Patient(context, assessment, today, metformin_blocked=_metformin_blocked(context))
    fired = [g for g in pathways.gates() if g["pathway"] == pathway["pathway"] and _gate_fires(patient, g)]
    stopping = [g for g in fired if g["outcome"] in ("no_candidate", "refer", "outside_pathway")]
    notes = [_gate_view(g) for g in fired if g["outcome"] == "note"]
    if stopping:
        first = stopping[0]
        result = _no_result(first["outcome"], first["message"], stopping, pathway, code)
        result["notes"] = notes
        return result

    built: list[dict[str, Any]] = []
    skipped = 0
    for group, rows in pathways.groups(pathway["pathway"]).items():
        primary = [r for r in rows if r["role"] == "primary"]
        candidate = _candidate(group, rows, [_path_state(patient, r) for r in primary], context, today)
        if candidate is None:
            skipped += 1
        else:
            built.append(candidate)

    ranked_pool, blocked, needs, not_offered = [], [], [], []
    for candidate in built:
        if candidate["eligibility"] == "excluded":
            not_offered.append(candidate)
        elif candidate["eligibility"] == "insufficient_information":
            needs.append(candidate)
        elif candidate["safety"]["blocked"] or candidate["safety"]["status"] == safety.CONTRAINDICATION:
            candidate["ranking"] = None
            blocked.append(candidate)
        else:
            fit = 1.0  # an eligible candidate met every condition of its path
            candidate["ranking"] = ranking.score(candidate, context, fit)
            ranked_pool.append(candidate)
    ranked = ranking.order(ranked_pool)

    if ranked:
        outcome, message = (
            "candidates",
            "Options for the treating doctor to consider, with their sources and safety status.",
        )
    elif needs:
        outcome, message = (
            "needs_information",
            "Options exist, but the record and the entries do not yet show whether they fit. Missing items are listed.",
        )
    elif blocked:
        outcome, message = (
            "no_candidate",
            "Every option that fits this patient has a contraindication detected by the safety tables. None can be selected.",
        )
    else:
        outcome, message = (
            "no_candidate",
            "Nothing in this pathway matches this patient's record and entries. No medicine option is suggested.",
        )
    return {
        "outcome": outcome, "message": message, "code": code,
        "pathway": {"id": pathway["pathway"], "title": pathway["title"], "population": pathway["population"], "guideline": pathway["guideline"]},
        "gates": [], "notes": notes, "candidates": ranked, "blocked": blocked, "needs_information": needs, "not_offered": not_offered,
        "skipped_groups": skipped,
        "kb": {"version": pathways.KB_VERSION, "notice": pathways.DEMO_NOTICE},
        "ranking_note": ranking.NOTE, "disclaimer": DISCLAIMER, "creates_prescription": False,
    }  # fmt: skip
