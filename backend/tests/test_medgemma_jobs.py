"""The background job that writes the summary's AI paragraph (services/icse/ai_jobs.py).

In-memory tables and a fake or mock model: no project database, no model, no network. What matters: the rule-built summary
is never lost, every outcome (ready, rejected, failed) is stored with its reason, identity never reaches the model, and with
MEDGEMMA_ENABLED off nothing runs.
"""

import asyncio
from dataclasses import replace
from datetime import date
from functools import partial

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from models import ClinicalSummary, PatientProfile, User
from services.icse import ai_jobs
from services.icse import medgemma_wording as wording
from services.icse.entities import extract_entities
from services.icse.summary import build_content, render_text
from services.medgemma_client import MedGemmaUnavailable

REPORT = "Test Result Unit Reference\nCreatinine 1.72 mg/dL 0.7-1.3 H\nHistory: known case of epilepsy.\nMedicines: Metformin 500 mg twice daily\n"
GOOD = (
    "Creatinine is above range at 1.72 mg/dL and is the finding to review first. Epilepsy is mentioned in the reports as a "
    "long-term condition, and metformin is a listed medicine."
)
NAME, PHONE, CNIC = "Irha Rafiq", "0300 1234567", "35202-1234567-1"


@pytest.fixture
def enabled(monkeypatch):
    monkeypatch.setattr(ai_jobs, "settings", replace(ai_jobs.settings, medgemma_enabled=True))


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    for table in (User.__table__, PatientProfile.__table__, ClinicalSummary.__table__):
        table.create(engine)
    # Like the app's SessionLocal: objects are kept after a commit. With the default (reload after commit) a save of an object
    # that was changed in place looks fine in a test and is silently lost in the app.
    with Session(engine, expire_on_commit=False) as session:
        yield session


def make_summary(db: Session, *, status: str | None = "queued", identity_in_text: bool = False) -> ClinicalSummary:
    db.add(
        User(
            id=1,
            email="p@example.com",
            hashed_password="x",
            full_name=NAME,
            role="PATIENT",
            phone=PHONE,
            is_active=True,
        )
    )
    db.add(PatientProfile(user_id=1, cnic=CNIC, date_of_birth=date(1990, 1, 1), gender="female"))
    text = REPORT + (f"Patient: {NAME} CNIC {CNIC} phone {PHONE}\n" if identity_in_text else "")
    source = {
        "report_id": 1,
        "title": "r1",
        "kind": "report",
        "date": "2026-05-01",
        "date_source": "printed",
        "entities": extract_entities(text),
    }
    content = build_content([source], [], [], date(2026, 12, 1), None)
    if identity_in_text:  # a fact line that carries the patient's identity, as a messy report can
        content["missing_data"].append(f"Check the report of {NAME}, CNIC {CNIC}, phone {PHONE}.")
    if status:
        ai_jobs.mark_queued(content)
        content["key_findings"]["ai"]["status"] = status
    summary = ClinicalSummary(
        patient_id=1,
        version=1,
        trigger="first",
        input_fingerprint="f",
        content_json=content,
        summary_text=render_text(content),
        source="rule_based",
        is_current=True,
    )
    db.add(summary)
    db.commit()
    return summary


def fake_writer(text=None, reasons=(), raise_=None, seen=None):
    async def write(facts: str) -> wording.Written:
        if seen is not None:
            seen.append(facts)
        if raise_:
            raise raise_
        return wording.Written(text=text, reasons=list(reasons), raw=text or "")

    return write


@pytest.mark.anyio
async def test_a_good_paragraph_is_stored_with_its_label_and_the_rule_sentence_is_kept_beside_it(db):
    summary = make_summary(db)
    rule_text = summary.content_json["key_findings"]["text"]
    assert await ai_jobs.process(db, summary.id, fake_writer(GOOD)) == "ready"
    db.refresh(summary)
    key = summary.content_json["key_findings"]
    assert key["text"] == GOOD and key["source"] == "medgemma" and key["rule_text"] == rule_text
    assert key["ai"]["status"] == "ready" and key["ai"]["label"] == "AI-generated (MedGemma), not clinically validated"
    assert key["ai"]["model"] == "google/medgemma-1.5-4b-it (Q4_K_M)"
    assert summary.source == "medgemma"
    assert GOOD in summary.summary_text and "AI-generated (MedGemma), not clinically validated" in summary.summary_text


@pytest.mark.anyio
async def test_a_rejected_paragraph_leaves_the_rule_wording_and_stores_why(db):
    summary = make_summary(db)
    rule_text = summary.content_json["key_findings"]["text"]
    assert await ai_jobs.process(db, summary.id, fake_writer(None, ["invented_numbers", "cut_off"])) == "rejected"
    db.refresh(summary)
    key = summary.content_json["key_findings"]
    assert key["text"] == rule_text and key["source"] == "rule_based" and summary.source == "rule_based"
    assert key["ai"]["status"] == "rejected" and key["ai"]["reason_codes"] == ["invented_numbers", "cut_off"]
    assert key["ai_not_used"] == key["ai"]["reason"] and "numbers" in key["ai"]["reason"]
    assert "AI-generated" not in summary.summary_text


@pytest.mark.anyio
async def test_a_model_that_cannot_be_reached_leaves_the_summary_as_it_was_and_says_so(db):
    summary = make_summary(db)
    rule_text = summary.content_json["key_findings"]["text"]
    assert (
        await ai_jobs.process(
            db, summary.id, fake_writer(raise_=MedGemmaUnavailable("The AI summary service took too long to answer."))
        )
        == "failed"
    )
    db.refresh(summary)
    key = summary.content_json["key_findings"]
    assert key["text"] == rule_text and key["ai"]["status"] == "failed" and "too long" in key["ai"]["reason"]


@pytest.mark.anyio
async def test_an_unexpected_error_never_raises_and_never_leaves_the_summary_stuck_on_writing(db):
    summary = make_summary(db)
    assert await ai_jobs.process(db, summary.id, fake_writer(raise_=RuntimeError("boom"))) == "failed"
    db.refresh(summary)
    assert summary.content_json["key_findings"]["ai"]["status"] == "failed"
    assert "boom" not in str(summary.content_json)  # no internal detail is stored


@pytest.mark.anyio
async def test_the_model_is_never_given_the_patients_name_cnic_or_phone(db):
    summary = make_summary(db, identity_in_text=True)
    seen: list[str] = []
    await ai_jobs.process(db, summary.id, fake_writer(GOOD, seen=seen))
    assert len(seen) == 1
    for secret in ("Irha", "Rafiq", "35202", "1234567", "0300"):
        assert secret not in seen[0]
    assert "[removed]" in seen[0] and "Creatinine" in seen[0]


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("reply", "status", "source", "codes"),
    [(GOOD, "ready", "medgemma", None), (GOOD.replace("1.72", "1.99"), "rejected", "rule_based", ["invented_numbers"])],
)
async def test_the_whole_path_with_a_mock_model_checks_numbers_before_anything_is_shown(
    db, reply, status, source, codes
):
    summary = make_summary(db)
    model = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": reply}, "finish_reason": "stop"}],
                "usage": {"completion_tokens": 40},
            },
        )
    )
    write = partial(wording.write_paragraph, base_url="http://llm:8080", transport=model)
    assert await ai_jobs.process(db, summary.id, write) == status
    db.refresh(summary)
    key = summary.content_json["key_findings"]
    assert key["source"] == source and key["ai"]["status"] == status
    if codes:
        assert key["ai"]["reason_codes"] == codes and "1.99" not in summary.summary_text


@pytest.mark.anyio
async def test_a_job_with_nothing_to_do_is_left_alone(db):
    summary = make_summary(db, status="ready")
    assert await ai_jobs.process(db, summary.id, fake_writer(GOOD)) is None
    assert await ai_jobs.process(db, 999, fake_writer(GOOD)) is None


def test_a_failed_paragraph_is_queued_again_but_only_when_the_model_is_on(db, enabled):
    summary = make_summary(db, status="failed")
    assert ai_jobs.retry_failed(db, summary) is True
    db.refresh(summary)
    assert summary.content_json["key_findings"]["ai"]["status"] == "queued"
    assert ai_jobs._queue.get_nowait() == summary.id
    assert ai_jobs.retry_failed(db, summary) is False  # no longer failed


def test_nothing_is_queued_when_the_model_is_off(db):
    summary = make_summary(db, status="failed")
    assert ai_jobs.retry_failed(db, summary) is False
    db.refresh(summary)
    assert summary.content_json["key_findings"]["ai"]["status"] == "failed"


def test_jobs_unfinished_at_a_restart_are_queued_again(db, enabled):
    summary = make_summary(db, status="writing")
    assert ai_jobs.requeue_unfinished(db) == 1
    db.refresh(summary)
    assert summary.content_json["key_findings"]["ai"]["status"] == "queued"
    assert ai_jobs._queue.get_nowait() == summary.id
    assert ai_jobs.requeue_unfinished(db) == 1  # still queued (not yet written): it stays in line
    ai_jobs._queue.get_nowait()


@pytest.mark.anyio
async def test_the_worker_does_nothing_when_the_model_is_off():
    stop = asyncio.Event()
    await asyncio.wait_for(ai_jobs.run_worker(stop), timeout=2)  # returns at once: nothing to wait for


def test_a_summary_from_before_this_feature_has_no_ai_status():
    assert ai_jobs.status_of({"key_findings": {"text": "x", "source": "rule_based"}}) is None
    assert ai_jobs.status_of({}) is None
