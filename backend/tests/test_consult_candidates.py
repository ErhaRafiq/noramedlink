"""Stages 4 to 6: the demonstration medicine knowledge base, the eligibility rules, the safety filter and the ranking.

What these tests hold the code to: every row names its source; nothing is invented or learned; a missing or unavailable
check is never shown as clear; safety comes before ranking; and "no medicine" is a normal result.
"""

import re
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
import pandera as pa
import pytest

from services.consult import candidates, pathways, ranking, safety
from services.consult.icd10 import get as icd_get
from services.consult.rules import MET, NOT_MET, UNKNOWN, Patient
from services.knowledge.tables import DATA, table
from services.mscie.engine import PatientContext, resolve

TODAY = date(2026, 12, 15)
RECENT = (TODAY - timedelta(days=10)).isoformat()
OLD = (TODAY - timedelta(days=200)).isoformat()
NON_EMPTY = pa.Check.str_length(min_value=1)
HTTPS = pa.Check.str_matches(r"^https://")
SOURCE_COLUMNS = {
    "source_org": pa.Column(str, NON_EMPTY),
    "source_title": pa.Column(str, NON_EMPTY),
    "source_ref": pa.Column(str, NON_EMPTY),
    "source_date": pa.Column(str, pa.Check.str_matches(r"^\d{4}-\d{2}")),
    "source_url": pa.Column(str, HTTPS),
    "source_quote": pa.Column(str, NON_EMPTY),
    "review_status": pa.Column(str, pa.Check.str_contains("not clinically reviewed")),
}


def person(**kw) -> PatientContext:
    base = {"age": 50, "sex": "female", "pregnancy": "not_pregnant", "allergy_status": "listed"}
    base.update(kw)
    return PatientContext(**base)


def lab(value: float, when: str = RECENT) -> dict:
    return {"eGFR": {"value": value, "unit": "mL/min", "date": when, "source": "a report"}}


def condition(name: str) -> dict:
    return {"name": name, "source": "a report"}


def names(result: dict, key: str = "candidates") -> list[str]:
    return [c["name"] for c in result[key]]


# ---- the knowledge base -----------------------------------------------------------------------------------------
def test_the_tables_match_their_schemas():
    pa.DataFrameSchema(
        {
            "pathway": pa.Column(str, NON_EMPTY, unique=True),
            "title": pa.Column(str, NON_EMPTY),
            "icd10": pa.Column(str, NON_EMPTY),
            "population": pa.Column(str, NON_EMPTY),
            "guideline": pa.Column(str, NON_EMPTY),
            "review_status": SOURCE_COLUMNS["review_status"],
        },
        strict=True,
    ).validate(table("consult_pathways"))
    pa.DataFrameSchema(
        {
            "gate_id": pa.Column(str, NON_EMPTY, unique=True),
            "pathway": pa.Column(str, NON_EMPTY),
            "when": pa.Column(str),
            "when_any": pa.Column(str),
            "outcome": pa.Column(str, pa.Check.isin(["no_candidate", "refer", "outside_pathway", "note"])),
            "message": pa.Column(str, NON_EMPTY),
            **SOURCE_COLUMNS,
        },
        strict=True,
    ).validate(table("consult_gates"))
    pa.DataFrameSchema(
        {
            "entry_id": pa.Column(str, NON_EMPTY, unique=True),
            "pathway": pa.Column(str, NON_EMPTY),
            "group": pa.Column(str, NON_EMPTY),
            "role": pa.Column(str, pa.Check.isin(["primary", "exclusion_source", "listing"])),
            "icd10": pa.Column(str, NON_EMPTY),
            "medicine": pa.Column(str, NON_EMPTY),
            "kind": pa.Column(str, pa.Check.isin(["medicine", "class", "regimen", "action"])),
            "tier": pa.Column(str),
            "tier_class": pa.Column(
                str, pa.Check.isin(["", "first_line", "alternative", "second_line", "consider", "listed"])
            ),
            "requires": pa.Column(str),
            "excludes": pa.Column(str),
            "doctor_confirms": pa.Column(str),
            "components": pa.Column(str),
            "note": pa.Column(str),
            **SOURCE_COLUMNS,
        },
        strict=True,
    ).validate(table("consult_medicines"))


def test_the_ranking_weights_sum_to_one_and_name_the_factors_used():
    weights = pathways_weights()
    assert round(sum(weights.values()), 6) == 1.0
    assert set(weights) == {"guideline_tier", "safety", "patient_fit", "information", "previous_response", "simplicity"}


def pathways_weights() -> dict[str, float]:
    return ranking.weights()


def test_every_code_in_the_knowledge_base_is_a_real_icd10_cm_code():
    codes = set()
    for row in pathways.entries():
        codes.update(row["icd10"].split(";"))
    for pathway in pathways.pathways().values():
        codes.update(pathway["icd10"])
    for code in codes:
        assert icd_get(code) is not None or len(code) == 3, f"{code} is not in the ICD-10-CM table"
    for pathway in pathways.pathways().values():
        for code in pathway["icd10"]:
            assert icd_get(code) is not None or any(
                row["code"].startswith(code + ".") for row in [icd_get(code + ".9") or {"code": ""}]
            ), code


def test_every_entry_and_gate_points_to_a_pathway_and_every_pathway_has_a_primary_source():
    ids = set(pathways.pathways())
    assert {e["pathway"] for e in pathways.entries()} <= ids
    assert {g["pathway"] for g in pathways.gates()} <= ids
    for pathway_id in ids:
        rows = [e for e in pathways.entries() if e["pathway"] == pathway_id]
        assert any(r["role"] == "primary" for r in rows), pathway_id


def test_a_primary_row_has_a_guideline_tier_and_a_listing_only_a_listing_tier():
    for row in pathways.entries():
        if row["role"] == "primary":
            assert row["tier"] and row["tier_class"] in pathways.TIER_CLASSES
            assert row["source_org"].startswith("National Institute"), (
                "an eligibility rule comes from a clinical guideline"
            )
        elif row["role"] == "listing":
            assert row["tier_class"] == "listed" and row["tier"]
            assert row["source_org"].startswith(("World Health", "Ministry of National Health"))


def test_no_dose_is_stored_and_no_medicine_is_invented():
    """A medicine name column holds names only; every named component is the guideline's own word."""
    for row in pathways.entries():
        assert not re.search(r"\d+\s?(mg|g|ml|mcg)\b", row["medicine"], flags=re.I), row["entry_id"]
        for part in row["components"]:
            if not part.startswith("class:"):
                assert (
                    part in row["source_quote"].lower()
                    or part in row["medicine"].lower()
                    or part in row["source_quote"].lower().replace("sglt-2", "sglt2")
                ), (
                    row["entry_id"],
                    part,
                )


def test_class_components_use_class_names_the_safety_tables_know():
    known = {c for row in table("medicines").to_dict("records") for c in row["classes"]}
    for row in pathways.entries():
        for part in row["components"]:
            if part.startswith("class:"):
                assert part.removeprefix("class:") in known, (row["entry_id"], part)


def test_every_token_in_the_tables_can_be_read():
    patient = Patient(person(), {}, TODAY)
    for row in pathways.entries():
        for token in [*row["requires"], *row["excludes"]]:
            patient.evaluate(token)
    for gate in pathways.gates():
        for token in [*gate["when"], *gate["when_any"]]:
            patient.evaluate(token)


def test_no_trained_model_is_used_anywhere_in_the_options_code():
    folder = Path(pathways.__file__).parent
    for name in ("pathways.py", "rules.py", "safety.py", "ranking.py", "candidates.py", "governance.py"):
        text = (folder / name).read_text(encoding="utf-8")
        imported = " ".join(re.findall(r"^(?:from|import)\s+(.+)$", text, flags=re.M)).lower()
        for word in ("lightgbm", "shap", "xgboost", "sklearn", "torch", "lambdarank", "cycle"):
            assert word not in imported, f"{name} imports {word}"


def test_nothing_in_the_options_code_can_write_a_prescription():
    folder = Path(pathways.__file__).parent
    for name in ("pathways.py", "rules.py", "safety.py", "ranking.py", "candidates.py", "governance.py"):
        text = (folder / name).read_text(encoding="utf-8")
        imports = " ".join(re.findall(r"^(?:from|import)\s+(.+)$", text, flags=re.M))
        assert "Prescription" not in imports and "prescri" not in imports.lower(), name
        assert "Prescription(" not in text and "PrescriptionItem(" not in text, name
    assert '"creates_prescription": False' in (folder / "candidates.py").read_text(encoding="utf-8")


# ---- the rules ---------------------------------------------------------------------------------------------------
def test_a_lab_that_is_missing_or_old_is_unknown_not_met_and_not_unmet():
    assert Patient(person(), {}, TODAY).evaluate("lab:eGFR>=45")[0] == UNKNOWN
    assert Patient(person(labs=lab(60, OLD)), {}, TODAY).evaluate("lab:eGFR>=45")[0] == UNKNOWN
    assert Patient(person(labs=lab(60)), {}, TODAY).evaluate("lab:eGFR>=45")[0] == MET
    assert Patient(person(labs=lab(40)), {}, TODAY).evaluate("lab:eGFR>=45")[0] == NOT_MET


def test_an_unentered_answer_is_unknown_and_never_a_no():
    patient = Patient(person(), {}, TODAY)
    assert patient.evaluate("input:fever_pain>=2")[0] == UNKNOWN
    assert Patient(person(), {"fever_pain": 3}, TODAY).evaluate("input:fever_pain>=2")[0] == MET
    assert Patient(person(), {"fever_pain": 1}, TODAY).evaluate("input:fever_pain>=2")[0] == NOT_MET
    assert Patient(person(), {"gi_bleeding": False}, TODAY).evaluate("input:gi_bleeding=yes")[0] == NOT_MET
    assert patient.evaluate("not:input:gi_bleeding=yes")[0] == UNKNOWN


def test_pregnancy_and_allergy_are_unknown_when_not_recorded():
    assert Patient(person(pregnancy="not_recorded"), {}, TODAY).evaluate("pregnancy:pregnant")[0] == UNKNOWN
    assert Patient(person(pregnancy="not_recorded", age=70), {}, TODAY).evaluate("pregnancy:pregnant")[0] == NOT_MET
    assert Patient(person(allergy_status="not_recorded"), {}, TODAY).evaluate("allergy:penicillin")[0] == UNKNOWN
    allergic = person(allergies=[{"name": "penicillin", "generics": [], "classes": ["penicillin"], "source": "x"}])
    assert Patient(allergic, {}, TODAY).evaluate("allergy:penicillin")[0] == MET


# ---- outcomes ----------------------------------------------------------------------------------------------------
def test_an_unsupported_diagnosis_returns_no_options_and_says_so():
    for code in ("J06.9", "R07.0", "ZZ9"):
        result = candidates.run(person(), code, {}, TODAY)
        assert result["outcome"] == "unsupported_diagnosis" and not result["candidates"] and result["pathway"] is None
        assert result["creates_prescription"] is False


def test_a_low_sore_throat_score_gives_no_antibiotic_with_the_guideline_wording():
    for entered in ({"fever_pain": 0}, {"fever_pain": 1}, {"centor": 2}, {"centor": 0, "fever_pain": 3}):
        result = candidates.run(person(), "J02.9", entered, TODAY)
        assert result["outcome"] == "no_candidate" and not result["candidates"], entered
        assert "Do not offer an antibiotic prescription" in result["gates"][0]["source"]["quote"]
        assert "NG84" in result["gates"][0]["source"]["title"]


def test_a_sore_throat_without_a_score_needs_information_not_a_guess():
    result = candidates.run(person(), "J02.9", {}, TODAY)
    assert result["outcome"] == "needs_information" and not result["candidates"]
    assert any("fever pain" in m for c in result["needs_information"] for m in c["missing"])


def test_a_higher_sore_throat_score_offers_the_guideline_first_choice_and_flags_it_for_review():
    result = candidates.run(person(), "J02.9", {"fever_pain": 4}, TODAY)
    assert result["outcome"] == "candidates"
    assert names(result) == ["phenoxymethylpenicillin"]
    option = result["candidates"][0]
    assert option["mandatory_review"] and option["safety"]["status"] == safety.REVIEW  # not in the safety tables
    assert option["safety"]["not_checked"], "a medicine the tables do not cover must say so"
    assert option["ranking"]["rank"] == 1


def test_a_penicillin_allergy_moves_the_sore_throat_choice_to_the_alternative():
    allergic = person(allergies=[{"name": "penicillin", "generics": [], "classes": ["penicillin"], "source": "x"}])
    result = candidates.run(allergic, "J02.9", {"centor": 4}, TODAY)
    assert names(result) == ["clarithromycin"]
    assert "phenoxymethylpenicillin" in names(result, "not_offered")
    pregnant = person(pregnancy="pregnant", allergies=allergic.allergies)
    assert names(candidates.run(pregnant, "J02.9", {"centor": 4}, TODAY)) == ["erythromycin"]


def test_hospital_referral_gates_stop_the_pathway():
    result = candidates.run(person(), "J02.9", {"fever_pain": 4, "severe_systemic_infection": True}, TODAY)
    assert result["outcome"] == "refer" and not result["candidates"]
    result = candidates.run(person(), "K30", {"gi_bleeding": True}, TODAY)
    assert result["outcome"] == "refer" and "same day" in result["message"]
    result = candidates.run(person(), "N39.0", {"fever": True}, TODAY)
    assert result["outcome"] == "refer"


def test_the_uti_pathway_is_for_non_pregnant_adult_women_only():
    assert candidates.run(person(pregnancy="pregnant"), "N39.0", {}, TODAY)["outcome"] == "outside_pathway"
    assert candidates.run(person(sex="male"), "N39.0", {}, TODAY)["outcome"] == "outside_pathway"
    unknown = candidates.run(person(pregnancy="not_recorded"), "N39.0", {}, TODAY)
    assert unknown["outcome"] == "needs_information", "pregnancy not recorded for a woman: ask, do not assume"


def test_uti_without_a_recent_egfr_cannot_offer_nitrofurantoin():
    result = candidates.run(person(), "N30.00", {}, TODAY)
    assert "nitrofurantoin" in names(result, "needs_information")
    assert any("eGFR" in m for c in result["needs_information"] if c["name"] == "nitrofurantoin" for m in c["missing"])
    low = candidates.run(person(labs=lab(40)), "N30.00", {}, TODAY)
    assert "nitrofurantoin" not in names(low) + names(low, "needs_information")
    assert "trimethoprim" in names(low)
    good = candidates.run(person(labs=lab(80)), "N30.00", {}, TODAY)
    assert {"nitrofurantoin", "trimethoprim"} <= set(names(good))


def test_second_choice_uti_options_wait_for_the_doctor_to_say_the_first_choice_failed():
    result = candidates.run(person(labs=lab(80)), "N39.0", {}, TODAY)
    assert {"pivmecillinam (a penicillin)", "fosfomycin"} <= set(names(result, "needs_information"))
    after = candidates.run(person(labs=lab(80)), "N39.0", {"first_choice_failed_or_unsuitable": True}, TODAY)
    assert "fosfomycin" in names(after)


def test_a_low_egfr_blocks_metformin_with_the_safety_rule_and_the_sglt2_alternative_follows():
    result = candidates.run(person(labs=lab(25)), "E11.9", {}, TODAY)
    blocked = result["blocked"]
    assert blocked and blocked[0]["safety"]["status"] == safety.CONTRAINDICATION
    assert any(a["rule_id"] == "CI-001" for a in blocked[0]["safety"]["alerts"])
    assert blocked[0]["ranking"] is None, "a blocked option is not ranked"
    assert "SGLT-2 inhibitor (monotherapy)" in names(result), "NG28 1.13.2: metformin contraindicated"


def test_kidney_disease_follows_the_egfr_bands_of_the_guideline():
    ckd = [condition("chronic kidney disease")]
    mid = candidates.run(person(labs=lab(25), conditions=ckd), "E11.9", {}, TODAY)
    assert set(names(mid)) == {"dapagliflozin + a DPP-4 inhibitor", "empagliflozin + a DPP-4 inhibitor"}
    low = candidates.run(person(labs=lab(15), conditions=ckd), "E11.9", {}, TODAY)
    assert names(low) == ["DPP-4 inhibitor"] and low["candidates"][0]["tier"] == "Consider"
    old = candidates.run(person(labs=lab(25, OLD), conditions=ckd), "E11.9", {}, TODAY)
    assert not old["candidates"] and old["needs_information"], "an old eGFR is not used"


def test_another_ng28_pathway_is_not_guessed():
    result = candidates.run(person(conditions=[condition("heart failure")]), "E11.9", {}, TODAY)
    assert result["outcome"] == "outside_pathway" and not result["candidates"]
    assert "does not encode" in result["message"]


def test_hypertension_follows_the_guideline_steps_and_never_both_ace_and_arb():
    diabetic = candidates.run(person(conditions=[condition("diabetes mellitus")]), "I10", {}, TODAY)
    assert {"ACE inhibitor", "angiotensin II receptor blocker (ARB)"} <= set(names(diabetic))
    young = candidates.run(person(age=40), "I10", {"family_origin": "other"}, TODAY)
    assert "ACE inhibitor" in names(young)
    older = candidates.run(person(age=60), "I10", {"family_origin": "other"}, TODAY)
    assert names(older) == ["calcium-channel blocker (CCB)"]
    taking_arb = person(age=40, medicines=[resolve("losartan")])
    result = candidates.run(taking_arb, "I10", {"family_origin": "other"}, TODAY)
    assert "ACE inhibitor" in names(result, "not_offered"), "NG136 1.4.34: do not combine an ACE inhibitor with an ARB"
    excluded = next(c for c in result["not_offered"] if c["name"] == "ACE inhibitor")
    assert any("Do not combine" in s["quote"] for s in excluded["sources"])


def test_without_family_origin_the_age_based_hypertension_paths_ask_for_it():
    result = candidates.run(person(age=40), "I10", {}, TODAY)
    assert not result["candidates"]
    assert any("family origin" in m for c in result["needs_information"] for m in c["missing"])


def test_ace_inhibitors_are_excluded_in_pregnancy_with_the_source():
    result = candidates.run(
        person(age=35, pregnancy="pregnant", conditions=[condition("diabetes mellitus")]), "I10", {}, TODAY
    )
    assert "ACE inhibitor" in names(result, "not_offered")
    source = next(c for c in result["not_offered"] if c["name"] == "ACE inhibitor")["sources"]
    assert any("not for use in pregnancy" in s["quote"] for s in source)


def test_a_potassium_rule_marks_an_ace_inhibitor_as_a_detected_contraindication():
    potassium = {"Potassium": {"value": 6.1, "unit": "mmol/L", "date": RECENT, "source": "a report"}}
    result = candidates.run(person(conditions=[condition("diabetes mellitus")], labs=potassium), "I10", {}, TODAY)
    assert {"ACE inhibitor", "angiotensin II receptor blocker (ARB)"} <= set(names(result, "blocked"))
    assert not result["candidates"]


def test_an_interaction_on_the_record_gives_an_interaction_warning():
    result = candidates.run(person(medicines=[resolve("warfarin")]), "B96.81", {"h_pylori": "positive"}, TODAY)
    statuses = {c["safety"]["status"] for c in result["candidates"] + result["blocked"]}
    assert safety.INTERACTION in statuses
    warned = next(c for c in result["candidates"] if c["safety"]["status"] == safety.INTERACTION)
    assert any(a["kind"] == "interaction" for a in warned["safety"]["alerts"])


def test_the_h_pylori_pathway_follows_penicillin_allergy_and_clarithromycin_exposure():
    allergic = person(allergies=[{"name": "penicillin", "generics": [], "classes": ["penicillin"], "source": "x"}])
    plain = candidates.run(person(), "B96.81", {"h_pylori": "positive"}, TODAY)
    assert len(plain["candidates"]) == 2
    assert not candidates.run(person(), "B96.81", {}, TODAY)["candidates"], "no positive test entered: no regimen"
    second = candidates.run(allergic, "B96.81", {"h_pylori": "positive"}, TODAY)
    assert names(second) == ["PPI + clarithromycin + metronidazole (7 days, twice daily)"]
    third = candidates.run(allergic, "B96.81", {"h_pylori": "positive", "clarithromycin_exposure": True}, TODAY)
    assert "PPI + bismuth + metronidazole + tetracycline (7 days)" in names(third)


def test_dyspepsia_options_and_the_ppi_first_wording():
    result = candidates.run(person(), "K30", {}, TODAY)
    assert {
        "proton pump inhibitor (full dose for 4 weeks)",
        "Helicobacter pylori 'test and treat' (a test, no medicine yet)",
    } <= set(names(result))
    test = next(c for c in result["candidates"] if c["kind"] == "action")
    assert (
        test["safety"]["status"] == safety.CLEAR
        and "no medicine is proposed" in " ".join(test["safety"]["notes"]).lower()
    )
    assert "H2 receptor antagonist (H2RA)" in names(result, "needs_information")


# ---- the safety filter -------------------------------------------------------------------------------------------
def entry(components: list[str], kind: str = "medicine") -> dict:
    return {"components": components, "kind": kind}


def test_a_covered_medicine_with_every_check_possible_reads_no_rule_triggered_and_says_it_is_not_safe_by_that():
    result = safety.check(entry(["metformin"]), person(labs=lab(90)), TODAY)
    assert result["status"] == safety.CLEAR
    assert "not a statement that the medicine is safe" in " ".join(result["notes"])


def test_a_missing_allergy_list_or_kidney_value_stops_a_clear_result():
    assert (
        safety.check(entry(["metformin"]), person(labs=lab(90), allergy_status="not_recorded"), TODAY)["status"]
        == safety.INSUFFICIENT
    )
    no_lab = safety.check(entry(["metformin"]), person(), TODAY)
    assert no_lab["status"] == safety.INSUFFICIENT and any("eGFR" in m for m in no_lab["missing"])
    assert safety.check(entry(["metformin"]), person(labs=lab(90, OLD)), TODAY)["status"] == safety.INSUFFICIENT


def test_a_medicine_the_tables_do_not_know_is_never_clear():
    result = safety.check(entry(["nitrofurantoin"]), person(labs=lab(90)), TODAY)
    assert result["status"] == safety.REVIEW and result["not_checked"]
    assert result["status"] != safety.CLEAR


def test_a_class_is_checked_as_a_class_and_never_clear():
    result = safety.check(entry(["class:ACE inhibitor"], "class"), person(), TODAY)
    assert result["status"] == safety.REVIEW and "checked as a class only" in result["not_checked"][0]
    assert safety.check(entry([], "class"), person(), TODAY)["status"] == safety.REVIEW


def test_a_contraindication_outranks_everything_else_and_blocks():
    result = safety.check(entry(["metformin"]), person(labs=lab(20), medicines=[resolve("warfarin")]), TODAY)
    assert result["status"] == safety.CONTRAINDICATION and result["blocked"]
    assert next(a["rule_id"] for a in result["alerts"]).startswith("CI-")


# ---- ranking -----------------------------------------------------------------------------------------------------
def fake(status: str, tier_class: str, components: list[str], missing: list[str] | None = None) -> dict:
    return {
        "name": f"{status}-{tier_class}", "components": components, "tier": "Offer", "tier_class": tier_class,
        "safety": {"status": status, "label": safety.LABELS[status], "missing": missing or [], "expected_checks": 2},
    }  # fmt: skip


def test_the_score_is_a_weighted_sum_and_each_factor_is_shown():
    candidate = fake(safety.CLEAR, "first_line", ["metformin"])
    scored = ranking.score(candidate, person(), 1.0)
    weights = ranking.weights()
    assert [f["factor"] for f in scored["factors"]] == list(weights)
    assert scored["score"] == pytest.approx(sum(f["value"] * f["weight"] for f in scored["factors"]), abs=0.002)
    assert all({"value", "weight", "contribution", "reason"} <= set(f) for f in scored["factors"])


def test_safety_comes_before_the_score():
    clear = fake(safety.CLEAR, "consider", ["metformin"])
    review = fake(safety.REVIEW, "first_line", ["metformin"])
    interaction = fake(safety.INTERACTION, "first_line", ["metformin"])
    for candidate in (clear, review, interaction):
        candidate["ranking"] = ranking.score(candidate, person(), 1.0)
    assert review["ranking"]["score"] > clear["ranking"]["score"], "the test needs the lower-safety one to score higher"
    ordered = ranking.order([interaction, review, clear])
    assert [c["safety"]["status"] for c in ordered] == [safety.CLEAR, safety.REVIEW, safety.INTERACTION]
    assert [c["ranking"]["rank"] for c in ordered] == [1, 2, 3]


def test_missing_information_lowers_the_information_factor():
    full = ranking.score(fake(safety.CLEAR, "first_line", ["metformin"]), person(), 1.0)
    gap = ranking.score(fake(safety.INSUFFICIENT, "first_line", ["metformin"], missing=["eGFR"]), person(), 1.0)
    value = {f["factor"]: f["value"] for f in gap["factors"]}
    assert value["information"] == 0.5 and {f["factor"]: f["value"] for f in full["factors"]}["information"] == 1.0


def test_a_previous_bad_response_lowers_the_previous_response_factor():
    context = person(previous=[{"generic": "metformin", "problem": True, "note": "stopped: nausea"}])
    scored = ranking.score(fake(safety.CLEAR, "first_line", ["metformin"]), context, 1.0)
    assert {f["factor"]: f["value"] for f in scored["factors"]}["previous_response"] == 0.2


# ---- traceability ------------------------------------------------------------------------------------------------
def test_every_displayed_option_traces_to_a_cited_source():
    scenarios = [
        (person(conditions=[condition("diabetes mellitus")]), "I10", {}),
        (person(labs=lab(80)), "N39.0", {"first_choice_failed_or_unsuitable": True}),
        (person(), "J02.9", {"fever_pain": 4}),
        (person(), "K30", {}),
        (person(), "B96.81", {"h_pylori": "positive"}),
        (person(labs=lab(90)), "E11.9", {}),
    ]
    seen = 0
    for context, code, assessment in scenarios:
        result = candidates.run(context, code, assessment, TODAY)
        assert result["kb"]["notice"].startswith("Demonstration knowledge base")
        assert "not an approved formulary" in result["kb"]["notice"] or "approved formulary" in result["kb"]["notice"]
        for option in [*result["candidates"], *result["needs_information"], *result["blocked"]]:
            seen += 1
            assert option["mandatory_review"] is True
            assert option["sources"], option["name"]
            primary = [s for s in option["sources"] if s["role"] == "primary"]
            assert primary, f"{option['name']} has no guideline source"
            for source in option["sources"]:
                assert (
                    source["organisation"]
                    and source["title"]
                    and source["reference"]
                    and source["url"].startswith("https://")
                )
                assert source["quote"] and source["date"] and source["review_status"]
    assert seen >= 10


def test_the_result_never_claims_validation_or_a_prescription():
    result = candidates.run(person(), "K30", {}, TODAY)
    assert result["creates_prescription"] is False
    text = (result["disclaimer"] + result["kb"]["notice"] + result["ranking_note"]).lower()
    assert "not a prescription" in text and "not clinically reviewed" in text and "not learned from data" in text
    assert "validated" not in text.replace("not clinically validated", "")


def test_the_knowledge_base_files_exist_in_the_data_folder():
    for name in ("consult_pathways.csv", "consult_gates.csv", "consult_medicines.csv", "consult_ranking_weights.csv"):
        assert (DATA / name).exists()
    assert len(pd.read_csv(DATA / "consult_medicines.csv")) >= 50


def test_the_checks_a_doctor_must_confirm_are_listed_one_by_one():
    result = candidates.run(person(conditions=[condition("diabetes mellitus")]), "I10", {}, TODAY)
    acei = next(c for c in result["candidates"] if c["name"] == "ACE inhibitor")
    assert len(acei["doctor_confirms"]) == 2
    assert all(" // " not in item for item in acei["doctor_confirms"])
