"""Consultation decision support, stages 1 and 2: gaps are flagged (never assumed normal), history and new input stay
apart, thin input asks for more assessment, and no cycle data is ever read."""

import ast
import pathlib

import pytest
from pydantic import ValidationError

from schemas import ConsultationCreate
from services.consult import extraction, history


def base_history(**over):
    data = {
        "demographics": {"age": 40, "sex": "female", "pregnancy": "not_pregnant", "weight": {"value": 60, "date": "2026-12-01", "current": True}},
        "diagnoses": [{"name": "hypertension"}],
        "medicines": {"active": [{"name": "amlodipine"}], "discontinued": []},
        "allergies": [], "allergy_status": "none_recorded",
        "labs": [
            {"test": "Creatinine", "date": "2026-12-01", "outdated": False},
            {"test": "ALT", "date": "2026-12-01", "outdated": False},
        ],
        "notes": [], "treatment_responses": [], "unreadable_reports": [],
    }  # fmt: skip
    data.update(over)
    return data


def codes(h):
    return {g["code"] for g in history._gaps(h)}


def test_a_complete_record_has_no_gaps():
    assert codes(base_history()) == set()


def test_missing_things_are_flagged_not_assumed_normal():
    empty = base_history(
        diagnoses=[], labs=[], allergy_status="not_recorded", medicines={"active": [], "discontinued": []},
        demographics={"age": 30, "sex": "female", "pregnancy": "not_recorded", "weight": None},
    )  # fmt: skip
    assert codes(empty) >= {
        "allergies_not_recorded", "no_diagnoses", "no_labs", "no_kidney_result", "no_liver_result",
        "pregnancy_not_recorded", "no_weight", "no_medicines",
    }  # fmt: skip


def test_an_old_kidney_result_is_flagged_as_outdated():
    old = base_history(
        labs=[
            {"test": "eGFR", "date": "2024-01-01", "outdated": True},
            {"test": "ALT", "date": "2026-12-01", "outdated": False},
        ]
    )
    assert codes(old) == {"kidney_outdated"}


def test_unreadable_reports_are_named_as_a_gap():
    assert "unreadable_reports" in codes(base_history(unreadable_reports=[{"report_id": 3}]))


def test_what_the_doctor_enters_is_kept_apart_from_the_history():
    symptoms = [{"text": "cough", "duration": "3 days", "severity": "mild"}]
    context = history.patient_context(
        {**base_history(), "gaps": []}, symptoms, "dry cough", {"examination": None, "vitals": {}}
    )
    assert context["current"]["entered"] == "this consultation" and context["current"]["symptoms"] == symptoms
    assert "symptoms" not in context["history"]
    assert context["history"]["medicines"]["active"][0]["name"] == "amlodipine"


def test_thin_input_asks_for_more_assessment():
    entities = extraction._stated([{"text": "Cough", "duration": None, "severity": None}])
    result = extraction.sufficiency(entities)
    assert result["sufficient"] is False and len(result["needs"]) == 2
    assert extraction.sufficiency([])["needs"] == ["Enter at least one symptom the patient reports now."]
    complete = extraction._stated([{"text": "cough", "duration": "3 days", "severity": "mild"}])
    assert extraction.sufficiency(complete) == {"sufficient": True, "needs": []}


def test_model_entities_are_only_suggestions(monkeypatch):
    async def fake(text, fields=None):
        return [{"text": "fever", "label": "Symptom", "confidence": 0.9}], {
            "source": "biobert",
            "model": "m",
            "warning": None,
        }

    monkeypatch.setattr(extraction, "extract_medical_entities", fake)
    out, meta = extraction._suggestions("fever and cough", [])
    assert out[0]["certainty"] == "model suggestion" and out[0]["method"] == "biobert" and out[0]["confidence"] == 0.45
    assert meta["source"] == "biobert"
    # something the doctor already stated is not repeated as a suggestion
    out, _ = extraction._suggestions("fever", [{"type": "symptom", "name": "fever"}])
    assert out == []


def test_input_validation():
    ok = {"symptoms": [{"text": "cough", "duration": "3 days", "severity": "mild"}]}
    assert ConsultationCreate(**ok)
    for bad in (
        {"symptoms": []},
        {"symptoms": [{"text": "x"}]},
        {"symptoms": [{"text": "cough", "severity": "awful"}]},
        {**ok, "findings": {"vitals": {"systolic": 120}}},
        {**ok, "findings": {"vitals": {"systolic": 80, "diastolic": 90}}},
        {**ok, "findings": {"vitals": {"temperature_c": 60}}},
    ):
        with pytest.raises(ValidationError):
            ConsultationCreate(**bad)


def test_consultation_code_never_reads_cycle_data():
    root = pathlib.Path(__file__).resolve().parents[1] / "services" / "consult"
    for path in root.glob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            names = []
            if isinstance(node, ast.ImportFrom):
                names = [node.module or ""] + [a.name for a in node.names]
            elif isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            assert not any("cycle" in n for n in names), f"{path.name} imports cycle data"
