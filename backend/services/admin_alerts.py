"""Alerts for the administrator, kept until acknowledged (SRS FR-14.4).

Today there is one kind: repeated failed sign-ins on one account. The sign-in route counts each failure for a real
account inside a 15-minute window; at 5 an alert is raised (once: a second burst updates the open one). A good
sign-in clears the count. The alert names the account's e-mail, never a password or a guess. The account is also
slowed down by the per-account rate limit (rate_limit.py), which is the "temporary lock" the SRS describes.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models import AdminAlert, LoginFailure, User

FAILED_LOGIN_THRESHOLD = 5
FAILED_LOGIN_WINDOW = timedelta(minutes=15)
FAILED_LOGINS = "failed_logins"


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=UTC)


def raise_alert(
    db: Session, kind: str, title: str, body: str, subject_user_id: int | None = None, severity: str = "warning"
) -> AdminAlert | None:
    """An open alert, or None when one for this kind and account is already open (its text is refreshed instead)."""
    open_alert = (
        db.query(AdminAlert)
        .filter(
            AdminAlert.kind == kind,
            AdminAlert.subject_user_id == subject_user_id,
            AdminAlert.acknowledged_at.is_(None),
        )
        .first()
    )
    if open_alert is not None:
        open_alert.body = body
        return None
    alert = AdminAlert(kind=kind, title=title[:160], body=body, subject_user_id=subject_user_id, severity=severity)
    try:
        with db.begin_nested():
            db.add(alert)
            db.flush()
    except IntegrityError:  # two failures raced to raise it: the other one won
        return None
    return alert


def record_failed_login(db: Session, user: User) -> int:
    """Count one failed sign-in on a real account; raises the alert at the threshold. Returns the count."""
    now = _now()
    row = db.get(LoginFailure, user.id)
    if row is None:
        row = LoginFailure(user_id=user.id, count=0, window_started_at=now)
        db.add(row)
    elif now - _aware(row.window_started_at) > FAILED_LOGIN_WINDOW:
        row.count, row.window_started_at = 0, now
    row.count += 1
    if row.count >= FAILED_LOGIN_THRESHOLD:
        raise_alert(
            db,
            FAILED_LOGINS,
            "Repeated failed sign-ins",
            f"{row.count} failed sign-in attempts in the last 15 minutes on {user.email}. "
            "The account is slowed down by the sign-in limit. If this was not the owner, ask them to reset the password.",
            user.id,
        )
    db.commit()
    return row.count


def clear_failed_logins(db: Session, user: User) -> None:
    row = db.get(LoginFailure, user.id)
    if row is not None:
        db.delete(row)
        db.commit()


def open_alerts(db: Session) -> list[AdminAlert]:
    return (
        db.query(AdminAlert)
        .filter(AdminAlert.acknowledged_at.is_(None))
        .order_by(AdminAlert.created_at.desc(), AdminAlert.id.desc())
        .all()
    )


def acknowledge(db: Session, alert: AdminAlert, admin: User) -> AdminAlert:
    if alert.acknowledged_at is None:
        alert.acknowledged_at = _now()
        alert.acknowledged_by_id = admin.id
    return alert
