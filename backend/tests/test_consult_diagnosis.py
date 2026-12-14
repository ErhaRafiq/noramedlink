"""Stage 3: ICD-10-CM mapping and the doctor's confirmation. The mapper is checked against a small gold set; a
candidate is never a diagnosis; thin input returns what to assess instead of candidates."""

import pandas as pd
import pandera as pa
import pytest

from services.consult import diagnosis, icd10
from services.knowledge.tables import DATA

# (words, scope, a code that must be among the three offered)
GOLD = [
    ("cough", "symptom", "R05.9"),
    ("dry cough", "symptom", "R05.9"),
    ("headache", "symptom", "R51.9"),
    ("fever", "symptom", "R50.9"),
    ("chest pain", "symptom", "R07.9"),
    ("shortness of breath", "symptom", "R06.02"),
    ("vomiting", "symptom", "R11.10"),
    ("sore throat", "symptom", "J02.9"),
    ("abdominal pain", "symptom", "R10.9"),
    ("hypertension", "condition", "I10"),
    ("type 2 diabetes", "condition", "E11.9"),
    ("pneumonia", "condition", "J18.9"),
    ("asthma", "condition", "J45.909"),
    ("urinary tract infection", "condition", "N39.0"),
    ("anemia", "condition", "D64.9"),
]


def test_the_table_matches_its_schema():
    frame = pd.read_csv(DATA / "icd10cm.csv.gz", dtype=str, keep_default_na=False)
    pa.DataFrameSchema(
        {
            "code": pa.Column(str, pa.Check.str_matches(r"^[A-Z][0-9A-Z]{2}(\.[0-9A-Z]{1,4})?$"), unique=True),
            "description": pa.Column(str, pa.Check.str_length(min_value=1)),
            "terms": pa.Column(str),
            "chapter": pa.Column(str, pa.Check.str_matches(r"^[A-Z]$")),
        },
        strict=True,
    ).validate(frame, lazy=True)
    assert len(frame) > 70000
    assert (frame["chapter"] == frame["code"].str[0]).all()


@pytest.mark.parametrize(("words", "scope", "expected"), GOLD)
def test_common_wording_maps_to_the_expected_code(words, scope, expected):
    assert expected in [m["code"] for m in icd10.match(words, scope)]


def test_the_figure_is_words_found_and_never_a_probability():
    found = icd10.match("fever", "symptom")[0]
    assert set(found) == {"code", "description", "words_found", "uncertainty", "matched_text"}
    assert 0 <= found["words_found"] <= 100


def test_nonsense_and_too_short_words_return_nothing():
    assert icd10.match("blorp") == [] and icd10.match("ab") == []


def test_external_causes_are_never_offered():
    assert all(not m["code"].startswith(tuple("VWXY")) for m in icd10.match("fall from a ladder", "condition", 10))
    assert icd10.get("W19.XXXA") is None and icd10.get("I10")["description"].startswith("Essential")


def test_a_typing_slip_is_still_found_but_marked_as_partial():
    top = icd10.match("pnemonia", "condition")[0]
    assert top["code"] == "J18.9" and top["words_found"] < 100


def extraction(symptoms, sufficient=True):
    return {
        "entities": symptoms,
        "assessment": {"sufficient": sufficient, "needs": [] if sufficient else ["Enter at least one symptom."]},
    }


def test_thin_input_gives_no_candidates_and_says_what_is_needed():
    out = diagnosis.generate(extraction([], sufficient=False))
    assert out["candidates"] == [] and out["blocked"]["needs"] == ["Enter at least one symptom."]


def test_candidates_carry_their_evidence_and_no_classifier_is_claimed():
    entities = [
        {"type": "symptom", "name": "dry cough", "duration": "3 days", "severity": "mild", "certainty": "stated"}
    ]
    out = diagnosis.generate(extraction(entities))
    assert out["candidates"] and out["classifier"]["installed"] is False
    first = out["candidates"][0]
    assert first["code"] == "R05.9" and "dry cough" in first["evidence"][0] and "3 days" in first["evidence"][0]
    assert "not the chance that the patient has the condition" in out["classifier"]["note"]


def test_a_model_suggestion_is_labelled_as_one():
    entities = [{"type": "condition", "name": "pneumonia", "certainty": "model suggestion"}]
    first = diagnosis.generate(extraction(entities))["candidates"][0]
    assert "language model" in first["evidence"][0] and first["entity_certainty"] == "model suggestion"


def test_medicines_and_results_are_not_matched_to_diagnoses():
    entities = [{"type": "medication", "name": "paracetamol"}, {"type": "test_result", "name": "Creatinine"}]
    assert diagnosis.generate(extraction(entities))["candidates"] == []
