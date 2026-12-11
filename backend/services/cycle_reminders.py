"""The daily cycle reminder: 2 days before a predicted period, and 1 and 3 days late, at 9:00 Asia/Karachi.

A reminder is an in-app notification (and, when push is on, a phone tap). Its text is neutral on purpose, because a
lock screen can be read by anyone: "You have a cycle tracking update." Nothing about the period, a date or a symptom.
It is skipped while her profile says she is pregnant, while she is in a period, and for accounts that are closed.
A dedupe key (person, kind, predicted date) means a restart never sends one twice. The cycle data is read on the
server only; nothing is sent to an outside service.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from datetime import date

from sqlalchemy.orm import Session

from database import SessionLocal
from models import CycleSettings, User
from services import clock, cycle_rules, cycle_tracker, notifications

log = logging.getLogger("nora.cycle")

REMINDER_HOUR = 9  # local time (APP_TIMEZONE, default Asia/Karachi)
CHECK_SECONDS = 60
KIND = "cycle_reminder"
TITLE = "Cycle tracking"
BODY = "You have a cycle tracking update."
LINK = "/dashboard/patient/cycle"


def send_due(db: Session, today: date, only: set[int] | None = None) -> int:
    """Add today's reminders (for everyone, or only the given user ids, as the tests do). Returns how many."""
    query = (
        db.query(User)
        .join(CycleSettings, CycleSettings.user_id == User.id)
        .filter(User.is_active.is_(True), User.deleted_at.is_(None))
    )
    if only is not None:
        query = query.filter(User.id.in_(only))
    users = query.all()
    added = 0
    for user in users:
        if not cycle_tracker.is_female_patient(user) or cycle_tracker.is_paused(user, today):
            continue
        cfg = cycle_tracker.get_settings(db, user.id)
        periods = cycle_tracker.spans(cycle_tracker.period_rows(db, user.id))
        started = [p for p in periods if p.start <= today]
        prediction = cycle_rules.predict(started, cfg.usual_cycle_length if cfg else None)
        in_period = cycle_rules.ongoing_day(started, today) is not None
        kind = cycle_rules.reminder_kind(prediction, today, in_period)
        if kind is None or prediction is None:
            continue
        key = f"cycle:{user.id}:{kind}:{prediction.next_period.isoformat()}"
        if notifications.add(db, user.id, KIND, TITLE, BODY, link=LINK, dedupe_key=key) is not None:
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
            log.exception("The cycle reminder job hit an error; it will try again")
            return last_run
    return today


async def run(stop: asyncio.Event) -> None:
    last_run: date | None = None
    while not stop.is_set():
        last_run = await asyncio.to_thread(tick, last_run)
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(stop.wait(), timeout=CHECK_SECONDS)
