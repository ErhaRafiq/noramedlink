"""Reading a picture with MedGemma in the background: an X-ray, or a photo of a report that OCR could not read.

Routing (decided at upload, see `choose_route`):
  text        a PDF, Word file or photo OCR read well: the normal text pipeline, nothing here
  transcribe  a photo OCR read poorly: OCR text is kept and MedGemma also reads the picture; the patient checks its text
              against the original and may use it (the existing "edit the text" step), so it never changes a result alone
  xray        the patient said it is an X-ray, or OCR found next to no text: the picture goes straight to MedGemma

The model runs on this server (`medgemma_client` refuses any other address). It needs the vision projector file next to
the weights; without `MEDGEMMA_ENABLED=1` or with the model stopped the report keeps its picture and says so. Like the
summary paragraph, the job never raises and never blocks the upload: the answer arrives a minute or two later.

Status, kept in the report's `structured_data_json["image_reading"]` (no table of its own):
  queued / reading   waiting, or the model is looking now        ready       shown to the patient, with its label
  rejected           the answer broke a check and is withheld    failed      the model could not be reached or was too slow
  unavailable        MedGemma is switched off on this server

Only lengths and seconds are logged, never the picture or the answer.
"""

from __future__ import annotations

import asyncio
import contextlib
import copy
import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from PIL import Image
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from config import settings
from database import SessionLocal
from models import PatientReport
from services import image_prep, medgemma_client
from services.file_service import stored_path_to_disk_path
from services.medgemma_client import MedGemmaUnavailable

logger = logging.getLogger("nora.imagereading")

IMAGE_SUFFIXES = {"jpg", "jpeg", "png", "webp", "tif", "tiff", "heic", "heif"}  # file_type is stored without the dot
PENDING = ("queued", "reading")
MODEL_NAME = "google/medgemma-1.5-4b-it (Q4_K_M)"
WEAK_OCR_CHARS = 120  # fewer letters and digits than this, or a low score: the photo was read poorly
NO_OCR_CHARS = 25  # fewer than this: there is no document text to read at all (an X-ray, a body part, a scene)
WEAK_OCR_SCORE = 0.70

XRAY_LABEL = "AI observation – not a diagnosis"
XRAY_NOTE = "A doctor should review this image. This is an AI observation, not a diagnosis."
TRANSCRIBE_LABEL = "Read from the photo by AI (MedGemma). Check every word and number against the original."
ADVISORY = "AI-generated, advisory, verify with a clinician."

XRAY_SYSTEM = (
    "You describe the visible contents of medical images for a patient's saved health record. Describing what is "
    "visible is your job here and is expected; you are not being asked to diagnose, treat or give medical advice. "
    "A clinician reviews every note you write afterward."
)
XRAY_PROMPT = (
    "Write a short, plain-language note describing this picture for the patient's record.\n"
    "1. Say what kind of image it is and the body part, if you can tell.\n"
    "2. Describe visible structures and anything that stands out, each noted as slight, moderate or clear.\n"
    "3. Never state a disease name as fact, a diagnosis, or a medicine or dose.\n"
    "4. End with exactly: 'A doctor should review this image.'\n"
    "If the picture is not a medical image, or too unclear to describe, say only that.\n"
    "Write the note itself, with no other remarks."
)
# One earlier exchange, given to the model as style guidance (no picture attached to it): the text benchmark in
# docs/medgemma.md found that a worked example reduced refusals and copy-the-facts answers more than instructions alone.
XRAY_EXAMPLE: tuple[tuple[str, str], ...] = (
    (
        "[A knee X-ray was attached.]",
        "This is an X-ray of a knee, viewed from the front. The bones appear aligned, and the joint space looks "
        "roughly even on both sides. There is a faint irregular edge near the top of the shin bone (slight), which "
        "could be a normal variation or something worth checking. A doctor should review this image.",
    ),
)
TRANSCRIBE_SYSTEM = "You read photographed medical documents exactly as they are written."
TRANSCRIBE_PROMPT = (
    "Copy the text of this photographed report line by line. Put each table row on one line, with the cells separated by "
    "' | '. Do not add, correct, explain or guess anything. Write [unclear] where something cannot be read."
)

# Words that make an observation read like a diagnosis or a prescription. A reply with one is withheld, not edited.
# "Cannot confirm" or "not definite" are the opposite (a disclaimer), so a word with a negation just before it is let through.
_BANNED = re.compile(
    r"\bdefinite(?:ly)?\b|\bcertain(?:ly)?\b|\bconfirm(?:s|ed|ing)?\b|\byou have\b|\byou are suffering\b"
    r"|\bdiagnos(?:is|ed)\s+(?:is|of|as|with)\b|\bprescri|\b\d+(?:\.\d+)?\s?(?:mg|mcg|ml)\b|\btake\s+\d",
    re.IGNORECASE,
)
_NEGATION = re.compile(
    r"\b(?:not|nothing|none|cannot|can't|can not|unable to|never|no|without|nor|rule out|neither)\W+(?:\w+\W+){0,2}$",
    re.IGNORECASE,
)


def sounds_definite(text: str) -> bool:
    return any(not _NEGATION.search(text[max(0, m.start() - 40) : m.start()]) for m in _BANNED.finditer(text))


_queue: asyncio.Queue[int] = asyncio.Queue()


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


@dataclass(frozen=True)
class Route:
    name: str  # "text" | "transcribe" | "xray"
    reason: str  # plain words for the log and the report page


def letters_and_digits(text: str) -> int:
    return sum(ch.isalnum() for ch in text or "")


def choose_route(*, file_type: str, kind: str | None, ocr_text: str | None, ocr_score: float | None) -> Route:
    """Which way a stored file goes. `kind` is the patient's choice: "xray", "document" or None/"auto"."""
    if file_type.lower() not in IMAGE_SUFFIXES:
        return Route("text", "not a picture")
    chars = letters_and_digits(ocr_text or "")
    if kind == "xray":
        return Route("xray", "the patient said this is an X-ray")
    if kind != "document" and chars < NO_OCR_CHARS:
        return Route("xray", "the picture has almost no text")
    if chars < NO_OCR_CHARS:
        return Route("transcribe", "no text could be read from the document photo")
    if chars < WEAK_OCR_CHARS or (ocr_score is not None and ocr_score < WEAK_OCR_SCORE):
        return Route("transcribe", "the text was read poorly")
    return Route("text", "the text was read well")


def reading_state(kind: str, status: str, **extra: Any) -> dict[str, Any]:
    label = XRAY_LABEL if kind == "xray" else TRANSCRIBE_LABEL
    return {"kind": kind, "status": status, "label": label, "advisory": ADVISORY, **extra}


def initial_state(kind: str) -> dict[str, Any]:
    """The state stored with a new report. Without the model switched on the picture is kept and the page says so."""
    if not settings.medgemma_enabled:
        return reading_state(
            kind,
            "unavailable",
            reason="AI image reading is not switched on on this server. Your picture is saved; a doctor can look at it.",
        )
    return reading_state(kind, "queued", queued_at=_now())


def check_answer(kind: str, text: str, finish_reason: str) -> list[str]:
    """Why an answer must be withheld (empty list: it passes)."""
    reasons: list[str] = []
    body = (text or "").strip()
    if letters_and_digits(body) < 30:
        reasons.append("empty")
    if finish_reason == "length":
        reasons.append("cut_off")
    if kind == "xray" and sounds_definite(body):
        reasons.append("definite_wording")
    return reasons


REASON_TEXT = {
    "empty": "The model did not write a usable answer.",
    "cut_off": "The answer was cut off, so it was not used.",
    "definite_wording": "The answer sounded like a diagnosis or a prescription, so it was not shown.",
}


def final_text(kind: str, text: str) -> str:
    body = text.strip()
    return f"{body}\n\n{XRAY_NOTE}" if kind == "xray" else body


# ---------------------------------------------------------------------------------------------------------------- jobs
def enqueue(report_id: int) -> None:
    _queue.put_nowait(report_id)


def state_of(report: PatientReport) -> dict[str, Any]:
    data = report.structured_data_json
    return dict(data.get("image_reading") or {}) if isinstance(data, dict) else {}


def _store(db: Session, report: PatientReport, state: dict[str, Any]) -> None:
    data = copy.deepcopy(report.structured_data_json or {})
    data["image_reading"] = state
    report.structured_data_json = data
    flag_modified(report, "structured_data_json")
    db.commit()


def requeue_unfinished(db: Session) -> int:
    """After a restart: pictures still waiting or being read go back in the queue (only recent reports are looked at)."""
    since = datetime.now(UTC) - timedelta(days=3)
    count = 0
    for report in db.query(PatientReport).filter(PatientReport.upload_date >= since).all():
        state = state_of(report)
        if state.get("status") in PENDING:
            _store(db, report, {**state, "status": "queued"})
            enqueue(report.id)
            count += 1
    return count


def load_picture(path: Path, *, document: bool) -> image_prep.Prepared:
    with Image.open(path) as image:
        return image_prep.prepare_for_model(image, document=document)


async def process(db: Session, report_id: int, transport: Any = None) -> str | None:
    """Read one report's picture. Returns the final status (None when there was nothing to do). Never raises."""
    try:
        report = db.get(PatientReport, report_id)
        state = state_of(report) if report else {}
        if report is None or state.get("status") not in PENDING:
            return None
        kind = str(state.get("kind") or "xray")
        state.update(status="reading", started_at=_now())
        _store(db, report, state)

        prepared = await asyncio.to_thread(
            load_picture, stored_path_to_disk_path(report.file_url), document=kind != "xray"
        )
        state["image"] = {"width": prepared.width, "height": prepared.height, "kilobytes": len(prepared.jpeg) // 1024}
        logger.info(
            "Report %s: sending one %dx%d picture (%d KB) to MedGemma to %s.",
            report_id,
            prepared.width,
            prepared.height,
            len(prepared.jpeg) // 1024,
            "describe it" if kind == "xray" else "read its text",
        )
        system, prompt = (XRAY_SYSTEM, XRAY_PROMPT) if kind == "xray" else (TRANSCRIBE_SYSTEM, TRANSCRIBE_PROMPT)
        examples = XRAY_EXAMPLE if kind == "xray" else ()
        try:
            result = await medgemma_client.chat(
                system,
                prompt,
                examples=examples,
                images=[prepared.jpeg],
                max_tokens=700 if kind == "xray" else 1500,
                stop=None,
                transport=transport,
            )
        except MedGemmaUnavailable as exc:
            state.update(status="failed", reason=str(exc), finished_at=_now())
        else:
            reasons = check_answer(kind, result.text, result.finish_reason)
            if reasons:
                state.update(
                    status="rejected",
                    reason=" ".join(REASON_TEXT[r] for r in reasons),
                    reason_codes=reasons,
                    finished_at=_now(),
                )
            else:
                state.update(
                    status="ready",
                    text=final_text(kind, result.text),
                    model=MODEL_NAME,
                    seconds=round(result.seconds, 1),
                    finished_at=_now(),
                )
        _store(db, report, state)
        logger.info("Report %s: image reading %s.", report_id, state["status"])
        return str(state["status"])
    except Exception as exc:  # the report is already saved; a failure here must not stop the worker
        db.rollback()
        logger.warning("Report %s: the image reading job failed (%s).", report_id, type(exc).__name__)
        _mark_failed(db, report_id)
        return "failed"


def _mark_failed(db: Session, report_id: int) -> None:
    with contextlib.suppress(Exception):
        report = db.get(PatientReport, report_id)
        state = state_of(report) if report else {}
        if report is not None and state.get("status") in PENDING:
            _store(
                db,
                report,
                {**state, "status": "failed", "reason": "The picture could not be read.", "finished_at": _now()},
            )


async def run_worker(stop: asyncio.Event) -> None:
    if not settings.medgemma_enabled:
        logger.info("AI image reading is off (set MEDGEMMA_ENABLED=1 to read pictures)")
        return
    with SessionLocal() as db:
        again = requeue_unfinished(db)
    logger.info("Image reading worker started (%d unfinished picture(s) queued again).", again)
    while not stop.is_set():
        try:
            report_id = await asyncio.wait_for(_queue.get(), timeout=5)
        except TimeoutError:
            continue
        with SessionLocal() as db:
            await process(db, report_id)
    with contextlib.suppress(Exception):
        logger.info("Image reading worker stopped.")
