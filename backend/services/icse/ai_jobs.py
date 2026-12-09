"""Writing the summary's AI paragraph in the background (MedGemma, MEDGEMMA_ENABLED=1).

A regeneration never waits for the model. It stores the rule-built summary at once with `key_findings.ai.status =
"queued"`, and this worker (started in main.py, one job at a time) writes the paragraph a minute or two later. The doctor
sees "Summary is being written" and the rule-built sentence meanwhile; the page asks again until the status is final.

Status, stored in the version's own JSON (no table of its own):
  queued     waiting for the worker                          writing    the model is writing it now
  ready      the paragraph passed every check and is shown   rejected   it failed a check: the rule wording stays,
  failed     the model could not be reached or took too long            the reason (and its codes) are stored

Jobs that were unfinished when the server stopped are queued again at the next start. Nothing here raises: a failure of
the model must never break a request, only leave the rule-built summary in place.
"""

from __future__ import annotations

import asyncio
import contextlib
import copy
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from config import settings
from database import SessionLocal
from models import ClinicalSummary, User
from services.icse import medgemma_wording as wording
from services.icse.summary import render_text
from services.medgemma_client import MedGemmaUnavailable
from services.privacy import patient_identity_patterns

logger = logging.getLogger("nora.icse")

PENDING = ("queued", "writing")
MODEL_NAME = (
    "google/medgemma-1.5-4b-it (Q4_K_M)"  # stored with each paragraph, so a later model change can be told apart
)
_queue: asyncio.Queue[int] = asyncio.Queue()


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def mark_queued(content: dict[str, Any]) -> None:
    """Put the queued marker on a summary being built (before it is stored)."""
    content["key_findings"]["ai"] = {"status": "queued", "label": settings.medgemma_label, "queued_at": _now()}


def enqueue(summary_id: int) -> None:
    _queue.put_nowait(summary_id)


def status_of(content: dict[str, Any]) -> str | None:
    return ((content or {}).get("key_findings") or {}).get("ai", {}).get("status")


def _save(db: Session, summary: ClinicalSummary, content: dict[str, Any]) -> None:
    # A fresh copy, flagged as changed. The app's session keeps objects after a commit, so assigning the very object that is
    # already stored (and was then changed in place) writes nothing: the first smoke test lost the paragraph that way.
    summary.content_json = copy.deepcopy(content)
    flag_modified(summary, "content_json")
    summary.summary_text = render_text(content)
    db.commit()


def retry_failed(db: Session, summary: ClinicalSummary) -> bool:
    """Queue a summary whose AI paragraph failed (the model was down) again. True when it was queued."""
    if not settings.medgemma_enabled or status_of(summary.content_json) != "failed":
        return False
    content = copy.deepcopy(summary.content_json)
    mark_queued(content)
    content["key_findings"].pop("ai_not_used", None)
    _save(db, summary, content)
    enqueue(summary.id)
    return True


def requeue_unfinished(db: Session) -> int:
    """After a restart: every current summary still queued or being written goes back in the queue."""
    count = 0
    for summary in db.query(ClinicalSummary).filter(ClinicalSummary.is_current.is_(True)).all():
        if status_of(summary.content_json) in PENDING:
            content = copy.deepcopy(summary.content_json)
            content["key_findings"]["ai"]["status"] = "queued"
            _save(db, summary, content)
            enqueue(summary.id)
            count += 1
    return count


async def process(
    db: Session,
    summary_id: int,
    write: Callable[..., Awaitable[wording.Written]] = wording.write_paragraph,
) -> str | None:
    """Write one summary's paragraph. Returns the final status (None when there was nothing to do). Never raises."""
    try:
        summary = db.get(ClinicalSummary, summary_id)
        if summary is None or status_of(summary.content_json) not in PENDING:
            return None
        content = copy.deepcopy(summary.content_json)
        ai = content["key_findings"]["ai"]
        ai.update(status="writing", started_at=_now())
        _save(db, summary, content)

        patient = db.get(User, summary.patient_id)
        source_facts = wording.build_facts(content, patient_identity_patterns(patient))
        if not source_facts.strip():
            ai.update(status="rejected", reason="There were no findings to word.", reason_codes=[], finished_at=_now())
        else:
            try:
                written = await write(source_facts)
            except MedGemmaUnavailable as exc:
                ai.update(status="failed", reason=str(exc), reason_codes=["unavailable"], finished_at=_now())
                written = None
            if written is not None and written.text:
                rule_text = content["key_findings"]["text"]
                content["key_findings"] = {
                    "text": written.text,
                    "source": "medgemma",
                    "rule_text": rule_text,
                    "ai": ai,
                }
                summary.source = "medgemma"
                ai.update(status="ready", finished_at=_now(), model=MODEL_NAME)
                if written.result:
                    ai.update(seconds=round(written.result.seconds, 1), tokens=written.result.completion_tokens)
            elif written is not None:
                reason = wording.reason_text(written.reasons)
                content["key_findings"]["ai_not_used"] = reason
                ai.update(status="rejected", reason=reason, reason_codes=written.reasons, finished_at=_now())
        _save(db, summary, content)
        logger.info("Summary %s: AI paragraph %s.", summary_id, ai["status"])
        return ai["status"]
    except Exception as exc:  # the rule-built summary is already stored; a failure here must not stop the worker
        db.rollback()
        logger.warning("Summary %s: the AI paragraph job failed (%s).", summary_id, type(exc).__name__)
        _mark_failed(db, summary_id, "The AI paragraph could not be written (unexpected error).")
        return "failed"


def _mark_failed(db: Session, summary_id: int, reason: str) -> None:
    """Best effort: a job that broke must not leave the version showing "being written" until the next restart."""
    with contextlib.suppress(Exception):
        summary = db.get(ClinicalSummary, summary_id)
        if summary is not None and status_of(summary.content_json) in PENDING:
            content = copy.deepcopy(summary.content_json)
            content["key_findings"]["ai"].update(
                status="failed", reason=reason, reason_codes=["error"], finished_at=_now()
            )
            _save(db, summary, content)


async def run_worker(stop: asyncio.Event) -> None:
    if not settings.medgemma_enabled:
        logger.info("MedGemma summaries are off (set MEDGEMMA_ENABLED=1 to write them)")
        return
    with SessionLocal() as db:
        again = requeue_unfinished(db)
    logger.info("MedGemma summary worker started (%d unfinished job(s) queued again).", again)
    while not stop.is_set():
        try:
            summary_id = await asyncio.wait_for(_queue.get(), timeout=5)
        except TimeoutError:
            continue
        with SessionLocal() as db:
            await process(db, summary_id)
    with contextlib.suppress(Exception):
        logger.info("MedGemma summary worker stopped.")
