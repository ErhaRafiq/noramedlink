"""The daily health tracker reminder at 9:00 Asia/Karachi, for the trackers a patient chose.

A reminder is an in-app notification (and, when push is on, a phone tap). Its text is neutral on purpose, because a
lock screen can be read by anyone: "You have a health tracking update." Nothing about a reading or which tracker.
It is sent only when a chosen tracker has no reading yet today, and at most once a day (a dedupe key per person and
day, so a restart never sends one twice). It is skipped for accounts that are closed. The readings are read on the
server only; nothing is sent to an outside service.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from datetime import date, datetime, time

from sqlalchemy.orm import Session

from database import SessionLocal
from models import BodyMeasurement, User, VitalReading, VitalsSettings
from services import clock, notifications

log = logging.getLogger("nora.vitals")

REMINDER_HOUR = 9  # local time (APP_TIMEZONE, default Asia/Karachi)
CHECK_SECONDS = 60
KIND = "vitals_reminder"
TITLE = "Health tracking"
BODY = "You have a health tracking update."
LINK = "/dashboard/patient/vitals"


def _start_of(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=clock.zone())


def send_due(db: Session, today: date, only: set[int] | None = None) -> int:
    """Add today's reminders (for everyone, or only the given user ids, as the tests do). Returns how many."""
    query = (
        db.query(VitalsSettings)
        .join(User, User.id == VitalsSettings.user_id)
        .filter(User.is_active.is_(True), User.deleted_at.is_(None))
        .filter(
            (VitalsSettings.remind_bp.is_(True))
            | (VitalsSettings.remind_sugar.is_(True))
            | (VitalsSettings.remind_weight.is_(True))
        )
    )
    if only is not None:
        query = query.filter(VitalsSettings.user_id.in_(only))
    chosen = query.all()
    if not chosen:
        return 0
    ids = [c.user_id for c in chosen]
    logged = {
        (uid, kind)
        for uid, kind in db.query(VitalReading.user_id, VitalReading.kind)
        .filter(VitalReading.user_id.in_(ids), VitalReading.measured_at >= _start_of(today))
        .group_by(VitalReading.user_id, VitalReading.kind)
    }
    weighed = {
        uid
        for (uid,) in db.query(BodyMeasurement.patient_id)
        .filter(
            BodyMeasurement.patient_id.in_(ids),
            BodyMeasurement.status == "active",
            BodyMeasurement.weight_kg.isnot(None),
            BodyMeasurement.measured_on == today,
        )
        .group_by(BodyMeasurement.patient_id)
    }
    added = 0
    for cfg in chosen:
        due = (
            (cfg.remind_bp and (cfg.user_id, "bp") not in logged)
            or (cfg.remind_sugar and (cfg.user_id, "sugar") not in logged)
            or (cfg.remind_weight and cfg.user_id not in weighed)
        )
        if not due:
            continue
        key = f"vitals:{cfg.user_id}:{today.isoformat()}"
        if notifications.add(db, cfg.user_id, KIND, TITLE, BODY, link=LINK, dedupe_key=key) is not None:
            added += 1
    db.commit()
    return added


def tick(last_run: date | None) -> date | None:
    """Run once a day, from 9:00 local time on. Returns the date it has run for."""
    now = clock.now().astimezone(clock.zone())
    today = now.date()
    if last_run == today or now.hour < REMINDER_HOUR:
        return last_run
    with SessionLocal() as db:
        try:
            send_due(db, today)
        except Exception:
            db.rollback()
            log.exception("The health tracker reminder job hit an error; it will try again")
            return last_run
    return today


async def run(stop: asyncio.Event) -> None:
    last_run: date | None = None
    while not stop.is_set():
        last_run = await asyncio.to_thread(tick, last_run)
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(stop.wait(), timeout=CHECK_SECONDS)
