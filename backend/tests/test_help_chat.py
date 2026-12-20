import asyncio

import pytest

from services import help_chat
from services.ai_client import AiResult


def run(message, ai_text=None, history=None):
    calls = []

    async def fake(instructions, prompt):
        calls.append(prompt)
        return AiResult(text=ai_text, provider="fake") if ai_text is not None else AiResult(error="no key")

    result = asyncio.run(help_chat.answer(message, history, generate=fake))
    return result, calls


@pytest.mark.parametrize(
    "message", ["I have chest pain and cannot breathe", "my father has crushing chest pain", "she is unconscious"]
)
def test_warning_signs_get_only_the_1122_notice(message):
    result, calls = run(message, ai_text="Rest and drink water.")
    assert result["emergency"] and "1122" in result["answer"] and result["source"] == "rules"
    assert calls == []  # an AI never words an emergency


def test_no_emergency_when_the_sign_is_denied():
    result, _ = run("I have no chest pain, just a cold. How do I book an appointment?")
    assert not result["emergency"]


@pytest.mark.parametrize(
    "message",
    [
        "how much paracetamol should I take",
        "can I take ibuprofen with my blood pressure tablet",
        "is it safe to take aspirin",
        "should I stop my metformin",
    ],
)
def test_dose_and_safety_questions_are_not_answered_by_ai(message):
    result, calls = run(message, ai_text="Take 500 mg.")
    assert calls == [] and result["source"] == "rules" and "cannot tell you" in result["answer"]


@pytest.mark.parametrize("message", ["do I have diabetes", "what is wrong with me", "is it cancer"])
def test_diagnosis_questions_are_refused_with_no_ai(message):
    result, calls = run(message, ai_text="You have diabetes.")
    assert calls == [] and "cannot tell you what is wrong" in result["answer"]


def test_app_help_is_fixed_wording_with_a_link():
    result, calls = run("how do I book an appointment with a doctor?")
    assert calls == [] and result["suggestions"][0]["href"] == "/doctors"
    result, _ = run("how can I change my password")
    assert result["suggestions"][0]["href"] == "/profile"


def test_general_question_uses_the_ai_answer_when_it_passes():
    result, calls = run(
        "why is sleep important", ai_text="Sleep helps your body recover. Ask a doctor if you often sleep badly."
    )
    assert result["source"] == "fake" and calls and result["disclaimer"].startswith("AI-generated, advisory")


@pytest.mark.parametrize(
    "bad",
    [
        "You have a viral infection.",
        "Take 500 mg twice a day.",
        "This medicine is safe for you.",
        "I can see your reports and they look fine.",
        "As a doctor, I suggest rest.",
        "Go to the emergency room now. Call 1122 as you have chest pain and cannot breathe.",
        "x" * 2000,
    ],
)
def test_a_bad_ai_answer_is_replaced_by_the_fixed_one(bad):
    result, _ = run("tips for better sleep", ai_text=bad)
    assert result["source"] == "rules" and result["answer"] == help_chat.FALLBACK_ANSWER


def test_without_an_ai_key_the_fixed_answer_is_used():
    result, _ = run("tips for better sleep")
    assert result["answer"] == help_chat.FALLBACK_ANSWER


def test_history_reaches_the_prompt_but_only_the_last_turns():
    history = [{"role": "patient", "text": f"turn {i}"} for i in range(20)]
    _, calls = run("tips for better sleep", ai_text="Keep a regular bedtime.", history=history)
    assert "turn 19" in calls[0] and "turn 5" not in calls[0]


def test_every_reply_carries_the_note():
    for message in ["chest pain", "how much to take", "do I have flu", "how do I book", "tips for sleep"]:
        assert "advisory" in run(message)[0]["disclaimer"]
