"""Visit streaks and scores: awarding, settling and the summaries. Every award is a `points_events` row written here
on the server, when the real event happens; the totals on the profiles are a cache of those rows."""

from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models import Appointment, DoctorProfile, PatientProfile, PointsEvent, User, UserBadge
from services import clock
from services.gamification import rules
from services.scheduling import CLINIC_TZ, as_utc

MAX_BOOKING_AWARDS_PER_DAY = 2  # so booking and cancelling over and over cannot farm points


@dataclass
class Result:
    """What an endpoint returns so the screen can animate it."""

    points: int = 0
    score_before: int = 0
    score_after: int = 0
    level_up: bool = False
    new_badges: list[str] = field(default_factory=list)
    events: list[dict[str, Any]] = field(default_factory=list)
    extra: dict[str, Any] = field(default_factory=dict)

    def out(self, thresholds: tuple[int, ...]) -> dict[str, Any]:
        return {
            "points_awarded": self.points,
            "events": self.events,
            "score": self.score_after,
            "level": rules.level_info(self.score_after, thresholds),
            "level_up": self.level_up,
            "new_badges": self.new_badges,
            **self.extra,
        }


def _conflict(message: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, message)


def _local(moment: datetime) -> datetime:
    return as_utc(moment).astimezone(CLINIC_TZ)


def _end(appointment: Appointment) -> datetime:
    return as_utc(appointment.date) + timedelta(minutes=appointment.duration_minutes)


def patient_profile(db: Session, user: User) -> PatientProfile | None:
    return db.query(PatientProfile).filter(PatientProfile.user_id == user.id).first()


def doctor_profile(db: Session, user: User) -> DoctorProfile | None:
    return db.query(DoctorProfile).filter(DoctorProfile.user_id == user.id).first()


def _add_event(
    db: Session,
    user_id: int,
    role: str,
    kind: str,
    points: int,
    *,
    appointment_id: int | None = None,
    event_date: date | None = None,
) -> PointsEvent | None:
    """One new row, or None when that event was already written (the database refuses a second one)."""
    row = PointsEvent(
        user_id=user_id, role=role, type=kind, points=points, appointment_id=appointment_id, event_date=event_date
    )
    try:
        with db.begin_nested():
            db.add(row)
            db.flush()
    except IntegrityError:
        return None
    return row


def _record(result: Result, row: PointsEvent | None) -> bool:
    if row is None:
        return False
    result.points += row.points
    result.events.append({"type": row.type, "points": row.points})
    return True


def _count(db: Session, user_id: int, kind: str) -> int:
    return (
        db.query(func.count(PointsEvent.id)).filter(PointsEvent.user_id == user_id, PointsEvent.type == kind).scalar()
        or 0
    )


def _grant_badges(db: Session, user_id: int, earned: set[str]) -> list[str]:
    have = {b.badge_id for b in db.query(UserBadge).filter(UserBadge.user_id == user_id)}
    new = sorted(earned - have)
    for badge in new:
        db.add(UserBadge(user_id=user_id, badge_id=badge))
    return new


# --- patient --------------------------------------------------------------------------------------------


def _patient_badges(db: Session, user_id: int, profile: PatientProfile) -> list[str]:
    earned = rules.patient_badges(
        checkins=_count(db, user_id, "checkin"),
        best_streak=profile.best_streak,
        morning_checkins=_count(db, user_id, "early_bonus"),
    )
    return _grant_badges(db, user_id, earned)


def on_booked(db: Session, appointment: Appointment, patient: User) -> dict[str, Any] | None:
    """+20 for booking (at most twice a day). Returns the award for the booking response, or None."""
    profile = patient_profile(db, patient)
    if profile is None:
        return None
    today = clock.today()
    start = datetime.combine(today, datetime.min.time(), tzinfo=CLINIC_TZ).astimezone(UTC)
    done_today = (
        db.query(func.count(PointsEvent.id))
        .filter(PointsEvent.user_id == patient.id, PointsEvent.type == "book", PointsEvent.created_at >= start)
        .scalar()
    )
    if done_today >= MAX_BOOKING_AWARDS_PER_DAY:
        return None
    result = Result(score_before=profile.care_score)
    if _record(result, _add_event(db, patient.id, "patient", "book", rules.BOOK, appointment_id=appointment.id)):
        profile.care_score += result.points
    result.score_after = profile.care_score
    result.level_up = rules.level_up(result.score_before, result.score_after, rules.PATIENT_LEVELS)
    return result.out(rules.PATIENT_LEVELS) if result.points else None


def check_in(db: Session, patient: User, appointment: Appointment) -> dict[str, Any]:
    if appointment.user_id != patient.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found.")
    profile = patient_profile(db, patient)
    if profile is None:
        raise _conflict("Check-in is not available for this account.")
    if appointment.status != "BOOKED":
        raise _conflict("Only a booked appointment can be checked in to.")
    if appointment.checked_in_at is not None:
        raise _conflict("You have already checked in to this appointment.")
    now = clock.now()
    start = as_utc(appointment.date)
    if not rules.can_check_in(now, start):
        opens, _closes = rules.checkin_window(start)
        word = "opens" if now < opens else "closed"
        raise _conflict(f"Check-in {word}: it is open from 30 minutes before to 15 minutes after the appointment time.")

    settle_patient(db, patient)
    result = Result(score_before=profile.care_score)
    appointment.checked_in_at = now
    local = _local(start)
    _record(result, _add_event(db, patient.id, "patient", "checkin", rules.CHECKIN, appointment_id=appointment.id))
    if rules.is_morning(local):
        _record(
            result,
            _add_event(db, patient.id, "patient", "early_bonus", rules.MORNING_EXTRA, appointment_id=appointment.id),
        )
    profile.current_streak = rules.streak_after_checkin(profile.current_streak)
    profile.best_streak = max(profile.best_streak, profile.current_streak)
    bonus = rules.milestone_bonus(profile.current_streak)
    milestone = bool(bonus) and _record(
        result, _add_event(db, patient.id, "patient", "milestone", bonus, appointment_id=appointment.id)
    )
    reward = rules.checkin_reward(_count(db, patient.id, "checkin"), profile.streak_freezes)
    _record(result, _add_event(db, patient.id, "patient", "reward", reward["points"], appointment_id=appointment.id))
    if reward["kind"] == "freeze":
        profile.streak_freezes += 1
    profile.care_score += result.points
    result.score_after = profile.care_score
    result.level_up = rules.level_up(result.score_before, result.score_after, rules.PATIENT_LEVELS)
    result.new_badges = _patient_badges(db, patient.id, profile)
    result.extra = {
        "streak": {"current": profile.current_streak, "best": profile.best_streak, "freezes": profile.streak_freezes},
        "milestone": milestone,
        "reward": {"kind": reward["kind"], "points": reward["points"]},
        "morning": rules.is_morning(local),
    }
    return result.out(rules.PATIENT_LEVELS)


def _apply_miss(db: Session, profile: PatientProfile, appointment: Appointment) -> bool:
    row = _add_event(db, profile.user_id, "patient", "missed", 0, appointment_id=appointment.id)
    if row is None:
        return False
    profile.current_streak, profile.streak_freezes, _ = rules.streak_after_miss(
        profile.current_streak, profile.streak_freezes
    )
    return True


def settle_patient(db: Session, patient: User) -> None:
    """A visit the patient did not keep (no-show, or still open a day after it ended) ends the streak, or uses a
    freeze. Safe to call any time: each visit is settled once."""
    profile = patient_profile(db, patient)
    if profile is None:
        return
    now = clock.now()
    since = now - timedelta(days=30)
    rows = (
        db.query(Appointment)
        .filter(
            Appointment.user_id == patient.id,
            Appointment.checked_in_at.is_(None),
            Appointment.date >= since,
            Appointment.status.in_(("NO_SHOW", "BOOKED")),
        )
        .order_by(Appointment.date)
        .all()
    )
    for row in rows:
        if row.status == "BOOKED" and _end(row) + rules.MISSED_AFTER > now:
            continue
        _apply_miss(db, profile, row)


# --- doctor ---------------------------------------------------------------------------------------------


def _own_appointment(db: Session, doctor: User, appointment_id: int) -> Appointment:
    row = db.get(Appointment, appointment_id)
    if row is None or row.doctor_id != doctor.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found.")
    return row


def in_progress(db: Session, doctor: User) -> Appointment | None:
    since = clock.now() - timedelta(hours=12)
    return (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doctor.id,
            Appointment.status == "BOOKED",
            Appointment.started_at.is_not(None),
            Appointment.completed_at.is_(None),
            Appointment.started_at >= since,
        )
        .first()
    )


def start_visit(db: Session, doctor: User, appointment_id: int) -> dict[str, Any]:
    appointment = _own_appointment(db, doctor, appointment_id)
    profile = doctor_profile(db, doctor)
    if profile is None:
        raise _conflict("Starting visits is not available for this account.")
    if appointment.status != "BOOKED":
        raise _conflict("Only a booked appointment can be started.")
    if appointment.started_at is not None:
        raise _conflict("This visit has already been started.")
    now = clock.now()
    if not rules.start_window_open(now, as_utc(appointment.date), _end(appointment)):
        raise _conflict("A visit can be started from 15 minutes before its time.")
    current = in_progress(db, doctor)
    if current is not None:
        raise _conflict("Finish the visit in progress first.")
    appointment.started_at = now
    result = Result(score_before=profile.doctor_score)
    if rules.started_on_time(now, as_utc(appointment.date)):
        _record(
            result,
            _add_event(
                db, doctor.id, "doctor", "visit_start_on_time", rules.START_ON_TIME, appointment_id=appointment.id
            ),
        )
    else:
        _add_event(db, doctor.id, "doctor", "visit_start_late", 0, appointment_id=appointment.id)
    profile.doctor_score += result.points
    result.score_after = profile.doctor_score
    result.level_up = rules.level_up(result.score_before, result.score_after, rules.DOCTOR_LEVELS)
    result.new_badges = _doctor_badges(db, doctor.id, profile)
    result.extra = {"on_time": result.points > 0, "started_at": now}
    return result.out(rules.DOCTOR_LEVELS)


def _doctor_badges(db: Session, user_id: int, profile: DoctorProfile) -> list[str]:
    perfect = 0
    for day_event in db.query(PointsEvent).filter(PointsEvent.user_id == user_id, PointsEvent.type == "full_day"):
        late = _late_starts_on(db, user_id, day_event.event_date)
        perfect += 0 if late else 1
    earned = rules.doctor_badges(
        on_time_starts=_count(db, user_id, "visit_start_on_time"),
        perfect_days=perfect,
        best_clinic_streak=profile.best_clinic_streak,
        patients_seen=profile.patients_seen,
    )
    return _grant_badges(db, user_id, earned)


def _day_bounds(day: date) -> tuple[datetime, datetime]:
    start = datetime.combine(day, datetime.min.time(), tzinfo=CLINIC_TZ)
    return start.astimezone(UTC), (start + timedelta(days=1)).astimezone(UTC)


def _day_appointments(db: Session, doctor_id: int, day: date) -> list[Appointment]:
    start, end = _day_bounds(day)
    return (
        db.query(Appointment)
        .filter(Appointment.doctor_id == doctor_id, Appointment.date >= start, Appointment.date < end)
        .order_by(Appointment.date)
        .all()
    )


def _late_starts_on(db: Session, doctor_id: int, day: date | None) -> int:
    if day is None:
        return 0
    ids = [a.id for a in _day_appointments(db, doctor_id, day)]
    if not ids:
        return 0
    return (
        db.query(func.count(PointsEvent.id))
        .filter(
            PointsEvent.user_id == doctor_id,
            PointsEvent.type == "visit_start_late",
            PointsEvent.appointment_id.in_(ids),
        )
        .scalar()
    )


def on_finished(db: Session, appointment: Appointment, outcome: str) -> dict[str, Any] | None:
    """Called when the doctor closes a visit (COMPLETED or NO_SHOW). Pays the visit and, when the day is done, the day."""
    outcome = outcome.upper()
    patient = db.get(User, appointment.user_id)
    if outcome == "NO_SHOW" and patient is not None:
        profile = patient_profile(db, patient)
        if profile is not None and appointment.checked_in_at is None:
            _apply_miss(db, profile, appointment)
    if appointment.doctor_id is None:
        return None
    doctor = db.get(User, appointment.doctor_id)
    profile = doctor_profile(db, doctor) if doctor else None
    if profile is None:
        return None
    result = Result(score_before=profile.doctor_score)
    if outcome == "COMPLETED":
        appointment.completed_at = clock.now()
        if _record(
            result, _add_event(db, doctor.id, "doctor", "visit_complete", rules.COMPLETE, appointment_id=appointment.id)
        ):
            profile.patients_seen += 1
    day = _local(appointment.date).date()
    full_day = False
    statuses = [a.status for a in _day_appointments(db, doctor.id, day)]
    if (
        rules.day_is_finished(statuses)
        and not _has_day_event(db, doctor.id, "day_missed", day)
        and _record(result, _add_event(db, doctor.id, "doctor", "full_day", rules.FULL_DAY, event_date=day))
    ):
        profile.clinic_streak += 1
        profile.best_clinic_streak = max(profile.best_clinic_streak, profile.clinic_streak)
        full_day = True
    profile.doctor_score += result.points
    result.score_after = profile.doctor_score
    result.level_up = rules.level_up(result.score_before, result.score_after, rules.DOCTOR_LEVELS)
    result.new_badges = _doctor_badges(db, doctor.id, profile)
    result.extra = {
        "full_day": full_day,
        "clinic_streak": {"current": profile.clinic_streak, "best": profile.best_clinic_streak},
        "patients_seen": profile.patients_seen,
    }
    return result.out(rules.DOCTOR_LEVELS)


def _has_day_event(db: Session, user_id: int, kind: str, day: date) -> bool:
    return (
        db.query(PointsEvent.id)
        .filter(PointsEvent.user_id == user_id, PointsEvent.type == kind, PointsEvent.event_date == day)
        .first()
        is not None
    )


def settle_doctor(db: Session, doctor: User) -> None:
    """A past clinic day that still has an open booked visit ends the clinic streak. Each day is settled once."""
    profile = doctor_profile(db, doctor)
    if profile is None:
        return
    today = clock.today()
    now = clock.now()
    since, _ = _day_bounds(today - timedelta(days=30))
    rows = (
        db.query(Appointment)
        .filter(Appointment.doctor_id == doctor.id, Appointment.date >= since, Appointment.status == "BOOKED")
        .all()
    )
    for day in sorted({_local(r.date).date() for r in rows if _local(r.date).date() < today}):
        if _has_day_event(db, doctor.id, "full_day", day):
            continue
        if any(_end(r) > now for r in rows if _local(r.date).date() == day):
            continue
        if _add_event(db, doctor.id, "doctor", "day_missed", 0, event_date=day) is not None:
            profile.clinic_streak = 0


# --- summaries ------------------------------------------------------------------------------------------


def _week_days() -> list[date]:
    today = clock.today()
    monday = today - timedelta(days=today.weekday())
    return [monday + timedelta(days=i) for i in range(7)]


def _badge_list(db: Session, user_id: int, names: dict[str, str]) -> list[dict[str, Any]]:
    got = {b.badge_id: b.earned_at for b in db.query(UserBadge).filter(UserBadge.user_id == user_id)}
    return [{"id": key, "name": name, "earned": key in got, "earned_at": got.get(key)} for key, name in names.items()]


def first_name(user: User) -> str:
    parts = [p for p in user.full_name.replace("[DEMO]", "").split() if p.strip(".").lower() != "dr"]
    return parts[0] if parts else "Someone"


def patient_summary(db: Session, patient: User) -> dict[str, Any]:
    settle_patient(db, patient)
    profile = patient_profile(db, patient)
    if profile is None:
        return {"available": False}
    db.commit()
    now = clock.now()
    week = _week_days()
    kept_days = {
        _local(a.checked_in_at).date()
        for a in db.query(Appointment).filter(
            Appointment.user_id == patient.id, Appointment.checked_in_at >= _day_bounds(week[0])[0]
        )
    }
    nxt = (
        db.query(Appointment)
        .filter(Appointment.user_id == patient.id, Appointment.status == "BOOKED")
        .order_by(Appointment.date)
        .all()
    )
    nxt = next((a for a in nxt if _end(a) >= now), None)
    next_visit = None
    if nxt is not None:
        start = as_utc(nxt.date)
        local = _local(start)
        opens, closes = rules.checkin_window(start)
        next_visit = {
            "id": nxt.id,
            "doctor_id": nxt.doctor_id,
            "doctor_name": nxt.doctor_name,
            "date": nxt.date,
            "mode": nxt.mode,
            "reason": nxt.reason,
            "checked_in": nxt.checked_in_at is not None,
            "can_check_in": nxt.checked_in_at is None and rules.can_check_in(now, start),
            "check_in_opens": opens,
            "check_in_closes": closes,
            "points": rules.checkin_points(local),
            "morning": rules.is_morning(local),
            "seconds_until": int((start - now).total_seconds()),
        }
    return {
        "available": True,
        "score": profile.care_score,
        "level": rules.level_info(profile.care_score, rules.PATIENT_LEVELS),
        "streak": {"current": profile.current_streak, "best": profile.best_streak, "freezes": profile.streak_freezes},
        "week": [
            {"date": d, "label": d.strftime("%a"), "kept": d in kept_days, "today": d == clock.today()} for d in week
        ],
        "next_visit": next_visit,
        "book_with": _last_doctor(db, patient),
        "badges": _badge_list(db, patient.id, rules.PATIENT_BADGES),
        "how_it_works": {
            "book": rules.BOOK,
            "check_in": rules.CHECKIN,
            "morning_extra": rules.MORNING_EXTRA,
            "milestones": list(rules.MILESTONES),
            "milestone_bonus": rules.MILESTONE_BONUS,
            "reward_points": rules.CHECKIN_REWARD,
            "freeze_every": rules.FREEZE_EVERY,
            "check_in_window": "30 minutes before to 15 minutes after the appointment time",
        },
        "leaderboard": None,
    }


def _last_doctor(db: Session, patient: User) -> dict[str, Any] | None:
    """The doctor of the patient's most recent live appointment: who the "book your next visit" card offers."""
    row = (
        db.query(Appointment)
        .filter(
            Appointment.user_id == patient.id, Appointment.doctor_id.is_not(None), Appointment.status != "CANCELLED"
        )
        .order_by(Appointment.date.desc())
        .first()
    )
    return None if row is None else {"doctor_id": row.doctor_id, "doctor_name": row.doctor_name}


def _queue_state(a: Appointment) -> str:
    if a.status == "COMPLETED":
        return "done"
    if a.status == "NO_SHOW":
        return "no_show"
    if a.status == "BOOKED" and a.started_at is not None:
        return "in_progress"
    return "waiting"


def doctor_summary(db: Session, doctor: User) -> dict[str, Any]:
    settle_doctor(db, doctor)
    profile = doctor_profile(db, doctor)
    if profile is None:
        return {"available": False}
    db.commit()
    today = clock.today()
    rows = [a for a in _day_appointments(db, doctor.id, today) if a.status != "CANCELLED"]
    users = {u.id: u for u in db.query(User).filter(User.id.in_({a.user_id for a in rows}))} if rows else {}
    busy = in_progress(db, doctor)
    now = clock.now()
    queue = []
    for a in rows:
        state = _queue_state(a)
        queue.append(
            {
                "id": a.id,
                "date": a.date,
                "patient_id": a.user_id,
                "patient_first_name": first_name(users[a.user_id]) if a.user_id in users else "Patient",
                "reason": a.reason,
                "mode": a.mode,
                "state": state,
                "started_at": a.started_at,
                "can_start": state == "waiting"
                and busy is None
                and rules.start_window_open(now, as_utc(a.date), _end(a)),
                "start_points": rules.START_ON_TIME if now <= as_utc(a.date) else 0,
            }
        )
    expected = [q for q in queue if q["state"] != "no_show"]
    seen = sum(1 for q in expected if q["state"] == "done")
    week = _week_days()
    full_days = {
        e.event_date
        for e in db.query(PointsEvent).filter(
            PointsEvent.user_id == doctor.id, PointsEvent.type == "full_day", PointsEvent.event_date >= week[0]
        )
    }
    return {
        "available": True,
        "score": profile.doctor_score,
        "level": {
            **rules.level_info(profile.doctor_score, rules.DOCTOR_LEVELS),
            "name": rules.DOCTOR_LEVEL_NAMES[rules.level_info(profile.doctor_score, rules.DOCTOR_LEVELS)["level"] - 1],
        },
        "next_level_name": _next_name(profile.doctor_score),
        "level_names": list(rules.DOCTOR_LEVEL_NAMES),
        "clinic_streak": {"current": profile.clinic_streak, "best": profile.best_clinic_streak},
        "patients_seen": profile.patients_seen,
        "day": {"total": len(expected), "seen": seen, "to_go": len(expected) - seen},
        "queue": queue,
        "week": [{"date": d, "label": d.strftime("%a"), "kept": d in full_days, "today": d == today} for d in week],
        "badges": _badge_list(db, doctor.id, rules.DOCTOR_BADGES),
        "how_it_works": {
            "start_on_time": rules.START_ON_TIME,
            "complete": rules.COMPLETE,
            "full_day": rules.FULL_DAY,
            "start_window": "from 15 minutes before the booked time",
        },
        "leaderboard": _doctor_board(db, doctor, profile),
    }


def _next_name(score: int) -> str | None:
    info = rules.level_info(score, rules.DOCTOR_LEVELS)
    return rules.DOCTOR_LEVEL_NAMES[info["level"]] if info["next"] is not None else None


def _doctor_board(db: Session, doctor: User, profile: DoctorProfile) -> dict[str, Any]:
    if not profile.show_on_leaderboard:
        return {"opted_in": False, "rows": []}
    since = clock.now() - timedelta(days=7)
    members = (
        db.query(DoctorProfile, User)
        .join(User, User.id == DoctorProfile.user_id)
        .filter(DoctorProfile.show_on_leaderboard.is_(True), User.is_active.is_(True))
        .all()
    )
    totals = dict(
        db.query(PointsEvent.user_id, func.coalesce(func.sum(PointsEvent.points), 0))
        .filter(PointsEvent.role == "doctor", PointsEvent.created_at >= since)
        .group_by(PointsEvent.user_id)
        .all()
    )
    rows = sorted(
        (
            {
                "name": f"Dr. {first_name(user)}",
                "streak": p.clinic_streak,
                "points": int(totals.get(user.id, 0)),
                "is_me": user.id == doctor.id,
                "user_id": user.id,
            }
            for p, user in members
        ),
        key=lambda r: (-r["points"], -r["streak"], r["name"]),
    )[:10]
    for rank, row in enumerate(rows, 1):
        row["rank"] = rank
        del row["user_id"]
    return {"opted_in": True, "rows": rows}


def complete_visit(db: Session, doctor: User, appointment_id: int) -> dict[str, Any]:
    """Close the visit as COMPLETED through the same path as before (notifications included), then pay it."""
    from services import appointments as booking

    appointment = _own_appointment(db, doctor, appointment_id)
    if appointment.started_at is None:
        raise _conflict("Start the visit first.")
    booking.finish(db, appointment, "COMPLETED")  # pays the visit through on_finished
    return getattr(appointment, "gamification_result", None) or {"points_awarded": 0}
