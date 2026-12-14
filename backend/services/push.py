"""Push notifications to the phone app, through Expo's push service (https://docs.expo.dev/push-notifications/sending-notifications/).

A push is only a tap on the shoulder for a notification that already exists as a row (services/notifications.py): the
phone shows a short generic line and, when tapped, the app opens and reads the real one. So nothing private ever sits
on a lock screen: no names, no times, no medicines, no reasons. The data sent along is the notification's id and kind.

How it works: a loop started with the server (like the email worker) looks for notifications that are due, not read and
not yet pushed, sends one push per registered phone of that person, and writes `sent_at`. A reminder is a row scheduled
for later, so it is pushed when it falls due. Rows older than a short window are never pushed (a reminder that arrives
after the visit is worse than none). Phones Expo says no longer exist are forgotten. Off unless PUSH_ENABLED is set.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import timedelta

import httpx
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from config import settings
from database import SessionLocal
from models import Notification, NotificationToken
from services import clock, notifications

log = logging.getLogger("nora.push")

INTERVAL_SECONDS = 15
FRESH_FOR = timedelta(minutes=30)  # a notification that fell due longer ago than this is not pushed any more
BATCH = 100  # Expo accepts at most 100 messages in one request
TIMEOUT_SECONDS = 10.0
MAX_TOKENS_PER_USER = 5  # the newest phones of one person; older ones are forgotten when a new one registers
TOKEN_PATTERN = re.compile(r"^Expo(?:nent)?PushToken\[[A-Za-z0-9_\-]{8,200}\]$")
TITLE = "Nora MedLink"

# What a lock screen may say, by category. Nothing about what the notification is actually about.
GENERIC_TEXT = {
    "appointments": "You have an update about an appointment.",
    "home_visits": "You have an update about a home visit.",
    "payments": "You have an update about a payment.",
    "records": "There is an update to your health record.",
    "cycle": "You have a cycle tracking update.",
    "vitals": "You have a health tracking update.",
    "account": "You have a new notification.",
}


def is_valid_token(token: str) -> bool:
    return bool(TOKEN_PATTERN.match(token or ""))


def generic_body(kind: str) -> str:
    return GENERIC_TEXT.get(notifications.category_of(kind), GENERIC_TEXT["account"])


@dataclass(frozen=True)
class Outcome:
    """What Expo said about one message: delivered to Expo, a phone that is gone, or a failure worth retrying."""

    status: str  # "ok" | "gone" | "retry" | "failed"


def build_message(token: str, notification: Notification) -> dict:
    return {
        "to": token,
        "title": TITLE,
        "body": generic_body(notification.kind),
        "data": {"id": notification.id, "kind": notification.kind},
        "sound": "default",
        "priority": "high",
        "channelId": "updates",
        "ttl": int(FRESH_FOR.total_seconds()),
    }


def send(messages: Sequence[dict], post: Callable[..., httpx.Response] = httpx.post) -> list[Outcome]:
    """Send up to BATCH messages; one Outcome per message, in order. A failure of the whole request is "retry"."""
    if not messages:
        return []
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": "NoraMedLink academic prototype",
    }
    if settings.expo_access_token:
        headers["Authorization"] = f"Bearer {settings.expo_access_token}"
    try:
        response = post(
            settings.expo_push_url,
            json=list(messages),
            headers=headers,
            timeout=TIMEOUT_SECONDS,
            follow_redirects=False,
        )
    except httpx.HTTPError as exc:
        log.warning("Push: Expo could not be reached (%s)", type(exc).__name__)
        return [Outcome("retry")] * len(messages)
    if response.status_code != 200:
        retry = response.status_code == 429 or response.status_code >= 500
        log.warning("Push: Expo answered %s", response.status_code)
        return [Outcome("retry" if retry else "failed")] * len(messages)
    try:
        tickets = response.json().get("data") or []
    except ValueError:
        return [Outcome("retry")] * len(messages)
    outcomes: list[Outcome] = []
    for index in range(len(messages)):
        ticket = tickets[index] if index < len(tickets) and isinstance(tickets[index], dict) else {}
        if ticket.get("status") == "ok":
            outcomes.append(Outcome("ok"))
        elif (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
            outcomes.append(Outcome("gone"))
        else:
            outcomes.append(Outcome("failed"))
    return outcomes


def deliver_due(db: Session, post: Callable[..., httpx.Response] = httpx.post) -> int:
    """Push what is due. Returns how many rows were settled (pushed, or skipped because there is nothing to push to)."""
    if not settings.push_enabled:
        return 0
    now = clock.now()
    shown = func.coalesce(Notification.scheduled_for, Notification.created_at)  # when it fell due
    rows = (
        db.query(Notification)
        .filter(
            Notification.sent_at.is_(None),
            Notification.status == "UNREAD",
            or_(Notification.scheduled_for.is_(None), Notification.scheduled_for <= now),
            shown > now - FRESH_FOR,
        )
        .order_by(Notification.id)
        .limit(BATCH)
        .all()
    )
    if not rows:
        return 0
    tokens: dict[int, list[NotificationToken]] = {}
    for token in db.query(NotificationToken).filter(NotificationToken.user_id.in_({r.user_id for r in rows})).all():
        tokens.setdefault(token.user_id, []).append(token)

    pairs = [(row, token) for row in rows for token in tokens.get(row.user_id, [])]
    outcomes = send([build_message(token.token, row) for row, token in pairs], post) if pairs else []
    retry_rows: set[int] = set()
    gone: set[int] = set()
    for (row, token), outcome in zip(pairs, outcomes, strict=True):
        if outcome.status == "retry":
            retry_rows.add(row.id)
        elif outcome.status == "gone":
            gone.add(token.id)
    if gone:
        db.query(NotificationToken).filter(NotificationToken.id.in_(gone)).delete(synchronize_session=False)
    settled = 0
    for row in rows:
        if row.id in retry_rows:
            continue  # asked again on the next round, while it is still fresh
        row.sent_at = now
        settled += 1
    db.commit()
    return settled


def register(db: Session, user_id: int, token: str, platform: str) -> None:
    """Remember a phone for this person. A phone that changed hands moves to its new owner: it must never keep
    receiving the previous owner's tap on the shoulder."""
    now = clock.now()
    row = db.query(NotificationToken).filter(NotificationToken.token == token).first()
    if row is None:
        row = NotificationToken(user_id=user_id, token=token, platform=platform, last_seen_at=now)
        db.add(row)
    else:
        row.user_id, row.platform, row.last_seen_at = user_id, platform, now
    db.flush()
    mine = (
        db.query(NotificationToken)
        .filter(NotificationToken.user_id == user_id)
        .order_by(NotificationToken.last_seen_at.desc(), NotificationToken.id.desc())
        .all()
    )
    for old in mine[MAX_TOKENS_PER_USER:]:
        db.delete(old)
    db.commit()


def unregister(db: Session, user_id: int, token: str) -> None:
    """Forget a phone, only if it is this person's (someone else's token is not theirs to remove)."""
    db.query(NotificationToken).filter(NotificationToken.token == token, NotificationToken.user_id == user_id).delete(
        synchronize_session=False
    )
    db.commit()


def tick() -> int:
    with SessionLocal() as db:
        try:
            return deliver_due(db)
        except Exception:
            db.rollback()
            log.exception("The push worker hit an error; it will try again")
            return 0


async def run_worker(stop: asyncio.Event) -> None:
    if not settings.push_enabled:
        log.info("Push notifications are off (set PUSH_ENABLED=1 to send them)")
        return
    while not stop.is_set():
        await asyncio.to_thread(tick)
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(stop.wait(), timeout=INTERVAL_SECONDS)
