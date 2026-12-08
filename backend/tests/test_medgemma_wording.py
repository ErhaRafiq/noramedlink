"""The checks every MedGemma paragraph must pass before a doctor sees it (services/icse/medgemma_wording.py).

Synthetic facts only. Each rejection reason has a case, and a good paragraph, the instruction example and a typical
real answer pass or fail as they should.
"""

import httpx
import pytest

from services.icse import medgemma_wording as w
from services.privacy import identity_patterns

FACTS = (
    "- [CAUTION] Creatinine 1.51 mg/dL is over 1.3 mg/dL. For physician review.\n"
    "- [INFO] Long-term condition mentioned in 2 report(s): epilepsy (ICD-10 G40). Mentioned in report; not a confirmed diagnosis.\n"
    "- [INFO] Ongoing treatment in the most recent medicine list (report 4, dated 2026-07-14): losartan, furosemide.\n"
    "- Conditions mentioned in reports: epilepsy (long-term)\n"
    "- Medicines listed: losartan, furosemide\n"
    "- Missing: No vitals entered in the app."
)
GOOD = (
    "Creatinine is above range at 1.51 mg/dL and is the finding to review first. Epilepsy is mentioned in the reports as a "
    "long-term condition, and losartan and furosemide are listed medicines."
)
HIGH_FACTS = (
    "- [HIGH_RISK] Potassium 6.1 mmol/L is over 5.1 mmol/L. For physician review.\n- Medicines listed: spironolactone"
)


def test_a_good_paragraph_passes():
    assert w.check(GOOD, FACTS) == []


def test_the_example_passes_its_own_checks_and_is_not_inside_the_instructions():
    assert w.check(w.EXAMPLE_PARAGRAPH, w.EXAMPLE_FACTS) == []
    # Inside the instructions a small model copies the example's values into the answer (seen in the first benchmark run),
    # so it is an earlier exchange, and the instructions say never to use its values.
    for value in ("6.1", "13.8", "11.2", "salbutamol", "Potassium"):
        assert value not in w.INSTRUCTIONS_V2
    assert "made-up" in w.INSTRUCTIONS_V2 and "never use its values" in w.INSTRUCTIONS_V2
    assert w.PROMPT_V2.examples == ((f"Facts:\n{w.EXAMPLE_FACTS}", w.EXAMPLE_PARAGRAPH),)
    assert w.PROMPT_V1.examples == ()


def test_the_model_sees_instructions_then_the_example_exchange_then_the_real_facts():
    from services.medgemma_client import build_messages

    messages = build_messages(w.PROMPT_V2.instructions, "Facts:\n- real", w.PROMPT_V2.examples)
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    assert messages[-1]["content"] == "Facts:\n- real" and messages[2]["content"] == w.EXAMPLE_PARAGRAPH
    assert [m["role"] for m in build_messages("i", "p")] == ["system", "user"]


def test_the_instructions_forbid_what_the_checks_reject():
    for phrase in (
        "no notes",
        "no word count",
        "no checklist",
        "no list",
        "Do not copy the facts line by line",
        "Do not use the words normal",
    ):
        assert phrase in w.INSTRUCTIONS_V2


def test_cut_off_text_is_rejected_by_the_model_flag_or_a_missing_full_stop():
    assert "cut_off" in w.check(GOOD, FACTS, finish_reason="length")
    assert "cut_off" in w.check(GOOD[:-1], FACTS)  # ends mid-sentence


@pytest.mark.parametrize(
    "text",
    [
        GOOD + " Word count: 41 words.",
        GOOD + " Constraint Checklist: - Key findings paragraph: Yes",
        "Here is the paragraph: " + GOOD,
        GOOD + " (38 words)",
    ],
)
def test_notes_word_counts_and_checklists_are_rejected(text):
    assert "notes" in w.check(text, FACTS)


@pytest.mark.parametrize(
    "text",
    [
        "- Creatinine is above range at 1.51 mg/dL.\n- Epilepsy is mentioned in the reports as a long-term condition.",
        "1. Creatinine is above range at 1.51 mg/dL.\n2. Epilepsy is mentioned in the reports as a long-term condition.",
        "**Creatinine** is above range at 1.51 mg/dL and epilepsy is mentioned in the reports as a long-term condition.",
        "# Key findings\nCreatinine is above range at 1.51 mg/dL and epilepsy is mentioned in the reports.",
        "Creatinine is above range at 1.51 mg/dL.\nEpilepsy is mentioned in the reports as a long-term condition.",
    ],
)
def test_lists_headings_markdown_and_line_breaks_are_rejected(text):
    assert "format" in w.check(text, FACTS)


def test_copying_the_facts_line_by_line_is_rejected():
    copied = (
        "Creatinine 1.51 mg/dL is over 1.3 mg/dL. Long-term condition mentioned in 2 report(s): epilepsy. "
        "Ongoing treatment in the most recent medicine list: losartan, furosemide. Conditions mentioned in reports: epilepsy (long-term)."
    )
    assert "copies_facts" in w.check(copied, FACTS)


def test_a_paragraph_that_joins_the_facts_is_not_a_copy():
    assert w.copy_ratio(GOOD, FACTS) < w.COPY_LIMIT
    assert "copies_facts" not in w.check(GOOD, FACTS)


def test_a_number_that_is_not_in_the_facts_is_rejected():
    assert "invented_numbers" in w.check(GOOD.replace("1.51", "1.57"), FACTS)
    assert "invented_numbers" in w.check(GOOD + " Sodium is 140 mmol/L.", FACTS)


@pytest.mark.parametrize("word", ["normal", "safe", "healthy", "recommend"])
def test_words_the_rules_never_allow_are_rejected(word):
    text = f"Creatinine is above range at 1.51 mg/dL; the other results look {word} and epilepsy is mentioned in the reports."
    assert "banned_words" in w.check(text, FACTS)


def test_a_banned_word_that_is_in_the_facts_themselves_is_allowed():
    facts = FACTS + "\n- [INFO] Result inside the usual range for this test."
    assert "banned_words" not in w.check(
        "Creatinine is above range at 1.51 mg/dL; one result is described as normal in the facts. " + GOOD,
        facts + " normal",
    )


def test_a_finding_is_never_made_more_or_less_serious_than_the_rules_rated_it():
    assert "severity_changed" in w.check(GOOD.replace("above range", "urgently high"), FACTS)
    assert "severity_changed" in w.check(GOOD.replace("above range", "high-risk"), FACTS)
    assert "severity_changed" in w.check(GOOD.replace("above range", "only mildly raised"), FACTS)
    # "high-risk" is fine when the rules rated something high-risk
    assert "severity_changed" not in w.check(
        "Potassium is high-risk at 6.1 mmol/L, so it needs review first, and spironolactone is listed.", HIGH_FACTS
    )


def test_too_long_and_too_short_are_rejected():
    assert "too_long" in w.check(" ".join(["Creatinine is above range."] * 40), FACTS)
    assert "too_short" in w.check("Creatinine is high.", FACTS)


def test_a_leading_label_is_removed_not_rejected():
    assert w.clean("Key findings: " + GOOD) == GOOD
    assert w.check(w.clean("Key findings: " + GOOD), FACTS) == []


def test_the_reason_for_the_doctor_is_one_plain_sentence():
    text = w.reason_text(["copies_facts", "cut_off"])
    assert (
        text.startswith("The AI wording copied the facts") and text.endswith("so it was not used") and "1 more" in text
    )


def test_the_facts_sent_to_the_model_have_the_patients_identity_removed():
    identity = identity_patterns("Irha Rafiq", "0300 1234567", "35202-1234567-1")
    content = {
        "abnormal_results": [
            {
                "severity": "CAUTION",
                "message": "Creatinine 1.51 mg/dL is over 1.3 mg/dL. Patient Irha Rafiq, CNIC 35202-1234567-1, phone 03001234567.",
            }
        ],
        "flags": [],
        "conditions": [],
        "medications": {},
        "allergies": {},
        "missing_data": [],
    }
    sent = w.build_facts(content, identity)
    for secret in ("Irha", "Rafiq", "35202", "1234567", "0300"):
        assert secret not in sent
    assert "[removed]" in sent and "Creatinine 1.51 mg/dL" in sent


@pytest.mark.anyio
async def test_write_paragraph_returns_the_text_only_when_every_check_passes():
    def handler(reply):
        return httpx.MockTransport(
            lambda request: httpx.Response(
                200, json={"choices": [{"message": {"content": reply}, "finish_reason": "stop"}], "usage": {}}
            )
        )

    ok = await w.write_paragraph(FACTS, base_url="http://llm:8080", transport=handler("Key findings: " + GOOD))
    assert ok.text == GOOD and ok.reasons == []
    bad = await w.write_paragraph(FACTS, base_url="http://llm:8080", transport=handler(GOOD.replace("1.51", "9.99")))
    assert bad.text is None and bad.reasons == ["invented_numbers"] and "9.99" in bad.raw


def test_a_test_condition_or_medicine_that_is_not_in_the_facts_is_rejected():
    # The example's finding leaking into an answer: potassium is not among this patient's facts, and a name has no number to check.
    leaked = "Potassium is high and is the finding to review first. " + GOOD
    assert w.unlisted_names(leaked, FACTS) == ["potassium"]
    assert "unlisted_names" in w.check(leaked, FACTS)
    assert "unlisted_names" in w.check(GOOD + " Warfarin is also listed.", FACTS)
    assert "unlisted_names" in w.check(GOOD.replace("Epilepsy", "Asthma"), FACTS)


def test_naming_only_what_the_facts_name_is_fine_whatever_the_wording():
    assert w.unlisted_names(GOOD, FACTS) == []
    assert w.unlisted_names("Serum creatinine is high; she has epilepsy and takes losartan.", FACTS) == []
