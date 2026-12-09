"""A model suggestion (BioBERT, MedGemma) is never presented as a finding, whichever model made it.

One helper decides (services/entity_certainty.is_model_suggestion). These tests check the helper, check that no file
compares an entity's method with a model's name on its own (a new model would slip through that), and check the rules
that read entities with a "medgemma" suggestion in them.
"""

import re
from datetime import date
from pathlib import Path

import pytest

from services import patient_summary, report_explainer
from services.entity_certainty import MODEL_METHODS, is_model_suggestion
from services.icse import flags
from services.icse.summary import build_content
from services.lab_rules import assess

BACKEND = Path(__file__).resolve().parent.parent
ALLOWED = {"entity_certainty.py"}  # the one place that names the models
COMPARES_METHOD = re.compile(
    r"""method["']?\)?\s*(?:==|!=|\bin\b|\bnot in\b)\s*[(\[{]?\s*["'](?:biobert|medgemma)["']"""
)


def suggestion(method: str, **extra) -> dict:
    return {
        "type": "condition",
        "name": "asthma",
        "method": method,
        "certainty": "model suggestion",
        "negated": False,
        **extra,
    }


@pytest.mark.parametrize("method", sorted(MODEL_METHODS))
def test_every_model_is_a_suggestion_by_method_or_by_label(method):
    assert is_model_suggestion({"method": method})
    assert is_model_suggestion({"method": "rules", "certainty": "model suggestion"})


@pytest.mark.parametrize("method", ["rules", "knowledge base", "structured field", "prescription pattern"])
def test_rule_entities_are_not_suggestions(method):
    assert not is_model_suggestion({"method": method, "certainty": "mentioned in report"})
    assert not is_model_suggestion({})


def test_no_file_compares_an_entitys_method_with_a_model_name_directly():
    offenders = []
    for path in BACKEND.rglob("*.py"):
        parts = path.relative_to(BACKEND).parts
        if "venv" in parts or "tests" in parts or path.name in ALLOWED:
            continue
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if COMPARES_METHOD.search(line):
                offenders.append(f"{path.relative_to(BACKEND)}:{number}: {line.strip()}")
    assert offenders == [], "use is_model_suggestion(entity) instead:\n" + "\n".join(offenders)


@pytest.mark.parametrize("method", sorted(MODEL_METHODS))
def test_a_suggestion_is_not_a_rule_entity_and_is_never_judged(method):
    result = {
        "type": "test_result",
        "name": "Creatinine",
        "value": "9.9",
        "unit": "mg/dL",
        "method": method,
        "certainty": "model suggestion",
    }
    assert flags._is_rule_entity(result) is False
    assert assess(result) is None
    assert patient_summary._rule(result) is False
    assert report_explainer._item(result) is None


@pytest.mark.parametrize("method", sorted(MODEL_METHODS))
def test_a_suggested_condition_or_medicine_never_reaches_the_summary_facts(method):
    entities = [
        suggestion(method),
        {
            "type": "medication",
            "name": "warfarin",
            "method": method,
            "certainty": "model suggestion",
            "negated": False,
            "status": "mentioned",
        },
    ]
    source = {
        "report_id": 1,
        "title": "r",
        "kind": "report",
        "date": "2026-01-01",
        "date_source": "printed",
        "entities": entities,
    }
    content = build_content([source], [], [], date(2026, 12, 1), None)
    assert content["conditions"] == []
    assert content["medications"]["from_reports"] == []
    assert content["flags"] == [] and content["abnormal_results"] == []
