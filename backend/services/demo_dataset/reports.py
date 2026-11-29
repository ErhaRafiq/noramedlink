"""1,000 text-only demo lab reports: the synthetic report generator's text (scripts/icse_bench/generate_patients.py,
every page marked SYNTHETIC TEST REPORT) run through the app's own rule checks. No AI, no OCR and no network: the
entities come from the knowledge base, the alerts from the rule engine and the summary from the fixed-rules builder.
"""

from __future__ import annotations

import random
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from services.demo_dataset.patients import PatientSpec
from services.icse.entities import ENTITIES_VERSION, extract_entities
from services.patient_summary import build_patient_summary
from services.report_breakdown import report_conclusion
from services.rule_validation_service import validate_medical_rules

REPORTS = 1000


@dataclass
class ReportSpec:
    patient_index: int
    uploaded_at: datetime
    title: str
    file_name: str
    text: str
    clinical_entities: list[dict[str, Any]]
    validation: dict[str, Any]
    patient_summary: str


def analyse(text: str) -> tuple[list[dict[str, Any]], dict[str, Any], str]:
    """(entities, validation, patient summary) for one report text, by the app's rules only."""
    entities = extract_entities(text, None, {}, None)
    validation = validate_medical_rules(text, {}, [], None, None)
    summary = build_patient_summary(text, entities, validation, "General", report_conclusion(text))
    return entities, validation, summary


def build_reports(
    rng: random.Random,
    patients: list[PatientSpec],
    as_of: datetime,
    lab_fn: Callable[..., Any],
    labs: Sequence[tuple],
) -> list[ReportSpec]:
    """`lab_fn(rng, day, panel, repeat)` returns an object with a text (the generator's Report); `labs` is its panel list."""
    adults = [p for p in patients if p.age >= 18]
    weights = [3.0 if p.entries else 1.0 for p in adults]
    out: list[ReportSpec] = []
    for number in range(1, REPORTS + 1):
        patient = rng.choices(adults, weights=weights)[0]
        uploaded = as_of - timedelta(days=rng.randint(1, 540), seconds=rng.randint(0, 80_000))
        report = lab_fn(rng, uploaded.date(), rng.sample(list(labs), rng.randint(5, 8)), rng.random() < 0.25)
        text = "\n".join(report.lines)
        entities, validation, summary = analyse(text)
        out.append(
            ReportSpec(
                patient.index,
                uploaded,
                f"Lab report {uploaded:%d %b %Y}",
                f"demo-lab-{number:04d}.txt",
                text,
                entities,
                validation,
                summary,
            )
        )
    out.sort(key=lambda r: r.uploaded_at)
    return out


def structured(report: ReportSpec) -> dict[str, Any]:
    """The structured_data_json the app keeps for a report (the keys the report page reads)."""
    return {
        "fields": {},
        "clinical_entities": report.clinical_entities,
        "clinical_entities_version": ENTITIES_VERSION,
        "rule_validation": report.validation,
        "rule_warnings": report.validation.get("warnings", []),
        "patient_summary": report.patient_summary,
        "patient_summary_source": "rule_based",
        "summary_method": "rule_based",
        "confidence_level": "Moderate",
        "uncertain_values": [],
        "demo": True,
    }
