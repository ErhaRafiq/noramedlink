"""Cycle tracking for female patients: storing periods and daily logs, and building what the pages show.

The rules (predictions, averages, warnings) are in `services/cycle_rules.py`; this module reads and writes the
tables, enforces who can use it and checks every date against her local calendar (`services/clock.py`, Asia/Karachi).

Privacy: nothing here is sent to an AI model or any outside service. Only the patient reads her own logs. A doctor
gets `doctor_summary` only, and only while an access grant is active AND she has switched sharing on (off by default).
Audit rows hold labels only, never a flow, symptom, mood or note.
"""

from __future__ import annotations

import calendar
from dataclasses import asdict
from datetime import date, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from models import CycleDayLog, CyclePeriod, CycleSettings, User
from services import audit, clock, cycle_rules, pregnancy
from services.profiles import age_on

NOT_AVAILABLE = "Cycle tracking is only available for female patients."
NOT_SET_UP = "Set up cycle tracking first."
ADVISORY_NOTE = cycle_rules.ADVISORY_NOTE
EXTRA_KEYS = ("discharge", "sex", "sleep", "energy", "lh_test")
PAUSED_NOTE = "Predictions and warnings are paused while your profile says you are pregnant."


# --- who may use it ------------------------------------------------------------------------------------------------


def is_female_patient(user: User) -> bool:
    profile = user.patient_profile
    return user.role.lower() == "patient" and profile is not None and (profile.gender or "").strip().lower() == "female"


def require_available(user: User) -> None:
    """403 for everyone who is not a female patient (the server decides; the page only follows)."""
    if not is_female_patient(user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, NOT_AVAILABLE)


def is_paused(user: User, today: date) -> bool:
    return pregnancy.state_for(user.patient_profile, today).pregnant


def _age(user: User, today: date) -> int | None:
    profile = user.patient_profile
    return age_on(profile.date_of_birth, today) if profile and profile.date_of_birth else None


# --- reading -------------------------------------------------------------------------------------------------------


def get_settings(db: Session, user_id: int) -> CycleSettings | None:
    return db.query(CycleSettings).filter(CycleSettings.user_id == user_id).first()


def period_rows(db: Session, user_id: int) -> list[CyclePeriod]:
    return db.query(CyclePeriod).filter(CyclePeriod.user_id == user_id).order_by(CyclePeriod.start_date).all()


def spans(rows: list[CyclePeriod]) -> list[cycle_rules.PeriodSpan]:
    return [cycle_rules.PeriodSpan(r.start_date, r.end_date, r.gap_flag) for r in rows]


def period_out(row: CyclePeriod) -> dict:
    length = None if row.end_date is None else (row.end_date - row.start_date).days + 1
    return {
        "id": row.id,
        "start_date": row.start_date,
        "end_date": row.end_date,
        "length_days": length,
        "ongoing": row.end_date is None,
        "gap_flag": row.gap_flag,
    }


def log_out(row: CycleDayLog) -> dict:
    return {
        "log_date": row.log_date,
        "flow": row.flow,
        "symptoms": list(row.symptoms or []),
        "moods": list(row.moods or []),
        "temperature_c": float(row.temperature_c) if row.temperature_c is not None else None,
        "note": row.note,
        **{key: (row.extras or {}).get(key) for key in EXTRA_KEYS},
    }


def heavy_days_by_period(db: Session, user_id: int, rows: list[CyclePeriod], today: date) -> dict[date, int]:
    """For each period start, how many of its days were logged as heavy flow."""
    if not rows:
        return {}
    heavy = [
        r.log_date
        for r in db.query(CycleDayLog.log_date).filter(CycleDayLog.user_id == user_id, CycleDayLog.flow == "heavy")
    ]
    out: dict[date, int] = {}
    for row in rows:
        last = row.end_date or min(row.start_date + timedelta(days=cycle_rules.MAX_PERIOD_DAYS - 1), today)
        out[row.start_date] = sum(1 for day in heavy if row.start_date <= day <= last)
    return out


def _current(rows: list[CyclePeriod], today: date) -> CyclePeriod | None:
    found = cycle_rules.ongoing_day(spans(rows), today)
    if found is None:
        return None
    return next((r for r in rows if r.start_date == found[0].start), None)


def overview(db: Session, user: User) -> dict:
    """Everything the cycle page shows. Not a female patient: {available: False} and nothing else."""
    if not is_female_patient(user):
        return {"available": False}
    today = clock.today()
    cfg = get_settings(db, user.id)
    rows = period_rows(db, user.id)
    paused = is_paused(user, today)
    out: dict = {"available": True, "set_up": cfg is not None, "paused": paused, "today_date": today}
    if cfg is None:
        return out | {"note": ADVISORY_NOTE}
    periods = spans(rows)
    age = _age(user, today)
    out["settings"] = _settings_out(cfg)
    out["averages"] = asdict(cycle_rules.averages(periods, today, age))
    out["last_period_start"] = rows[-1].start_date if rows else None
    current = _current(rows, today)
    out["current_period"] = period_out(current) if current else None
    if paused:
        out["note"] = PAUSED_NOTE
        return out
    prediction = cycle_rules.predict([p for p in periods if p.start <= today], cfg.usual_cycle_length)
    out["prediction"] = asdict(prediction) if prediction else None
    out["today"] = asdict(cycle_rules.today_status(periods, cfg.usual_cycle_length, cfg.usual_period_length, today))
    heavy = heavy_days_by_period(db, user.id, rows, today)
    out["warnings"] = [asdict(w) for w in cycle_rules.warnings(periods, heavy, today, age, cfg.usual_cycle_length)]
    out["note"] = ADVISORY_NOTE
    return out


def _settings_out(cfg: CycleSettings) -> dict:
    return {
        "usual_cycle_length": cfg.usual_cycle_length,
        "usual_period_length": cfg.usual_period_length,
        "share_with_doctors": cfg.share_with_doctors,
        "goal": cfg.goal,
        "discreet": cfg.discreet,
        "late_choice": cfg.late_choice,
    }


def calendar_month(db: Session, user: User, month: str) -> dict:
    """One month of the calendar: logged and predicted periods, fertile days, ovulation, and a dot on logged days."""
    today = clock.today()
    try:
        year, number = (int(part) for part in month.split("-"))
        first = date(year, number, 1)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use a month like 2026-03.") from exc
    last = date(year, number, calendar.monthrange(year, number)[1])
    cfg = get_settings(db, user.id)
    rows = period_rows(db, user.id)
    paused = is_paused(user, today)
    marks = cycle_rules.calendar_marks(
        spans(rows),
        None if paused or cfg is None else cfg.usual_cycle_length,
        cfg.usual_period_length if cfg else None,
        first,
        last,
        today,
    )
    if paused:  # logged periods stay; nothing is predicted
        marks = {d: m for d, m in marks.items() if m.period}
    logs = {
        r.log_date: r
        for r in db.query(CycleDayLog).filter(
            CycleDayLog.user_id == user.id, CycleDayLog.log_date >= first, CycleDayLog.log_date <= last
        )
    }
    days = []
    for offset in range((last - first).days + 1):
        day = first + timedelta(days=offset)
        mark = marks.get(day, cycle_rules.DayMarks())
        log = logs.get(day)
        days.append(
            {
                "day": day,
                "period": mark.period,
                "predicted_period": mark.predicted_period,
                "fertile": mark.fertile,
                "ovulation": mark.ovulation,
                "logged": log is not None,
                "flow": log.flow if log else None,
            }
        )
    return {"month": month, "paused": paused, "days": days}


# --- settings ------------------------------------------------------------------------------------------------------


def save_settings(
    db: Session,
    user: User,
    cycle_length: int,
    period_length: int,
    last_period_start: date | None,
    share: bool | None,
    goal: str | None = None,
    discreet: bool | None = None,
) -> CycleSettings:
    """Opt in, or change the usual lengths and the sharing switch. A last period start is used only while
    nothing is logged yet. Caller commits."""
    today = clock.today()
    cfg = get_settings(db, user.id)
    if cfg is None:
        cfg = CycleSettings(
            user_id=user.id,
            usual_cycle_length=cycle_length,
            usual_period_length=period_length,
            share_with_doctors=bool(share),
        )
        db.add(cfg)
    else:
        cfg.usual_cycle_length = cycle_length
        cfg.usual_period_length = period_length
        if share is not None and share != cfg.share_with_doctors:
            cfg.share_with_doctors = share
            audit.record(
                db,
                user,
                "cycle.sharing_on" if share else "cycle.sharing_off",
                patient_id=user.id,
                target_type="cycle",
                commit=False,
            )
    if goal is not None:
        cfg.goal = goal
    if discreet is not None:
        cfg.discreet = discreet
    if share and cfg.id is None:
        audit.record(db, user, "cycle.sharing_on", patient_id=user.id, target_type="cycle", commit=False)
    db.flush()
    if last_period_start is not None and not period_rows(db, user.id):
        _validate_dates(last_period_start, None, today)
        end = last_period_start + timedelta(days=period_length - 1)
        db.add(CyclePeriod(user_id=user.id, start_date=last_period_start, end_date=min(end, today)))
    return cfg


# --- periods -------------------------------------------------------------------------------------------------------


def _validate_dates(start: date, end: date | None, today: date) -> None:
    if start > today or (end is not None and end > today):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A period cannot be in the future.")
    if end is not None:
        if end < start:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "The end date is before the start date.")
        if (end - start).days + 1 > cycle_rules.MAX_PERIOD_DAYS:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                f"A period can last at most {cycle_rules.MAX_PERIOD_DAYS} days. Check the dates.",
            )


def _place(
    db: Session,
    user_id: int,
    usual_period_length: int,
    start: date,
    end: date | None,
    today: date,
    exclude_id: int | None = None,
) -> None:
    """Check a new or changed period against the others, and close an earlier ongoing one at her usual length."""
    _validate_dates(start, end, today)
    others = [r for r in period_rows(db, user_id) if r.id != exclude_id]
    new_last = end or start
    for other in others:
        other_last = other.end_date or other.start_date
        if start <= other_last and other.start_date <= new_last:
            raise HTTPException(status.HTTP_409_CONFLICT, "This period overlaps one you already logged.")
    if end is None and any(o.start_date > start for o in others):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Add an end date: a later period is already logged.")
    for other in others:
        if other.end_date is None and other.start_date < start:
            # An ongoing period she never ended: close it at her usual length (but before the new one starts).
            closing = other.start_date + timedelta(days=usual_period_length - 1)
            other.end_date = min(closing, start - timedelta(days=1), other.start_date + timedelta(days=14))


def _settings_required(db: Session, user: User) -> CycleSettings:
    cfg = get_settings(db, user.id)
    if cfg is None:
        raise HTTPException(status.HTTP_409_CONFLICT, NOT_SET_UP)
    return cfg


def add_period(db: Session, user: User, start: date, end: date | None, gap_flag: str | None = None) -> CyclePeriod:
    cfg = _settings_required(db, user)
    _place(db, user.id, cfg.usual_period_length, start, end, clock.today())
    row = CyclePeriod(user_id=user.id, start_date=start, end_date=end, gap_flag=gap_flag)
    # She said the late period was missed or forgotten: the next period after it ends a gap that is not a real cycle.
    # A back-dated entry (older than one already logged) leaves her answer alone.
    latest = db.query(func.max(CyclePeriod.start_date)).filter(CyclePeriod.user_id == user.id).scalar()
    if latest is None or start > latest:
        if row.gap_flag is None and cfg.late_choice in ("missed", "forgot"):
            row.gap_flag = cfg.late_choice
        cfg.late_choice = None
        cfg.late_choice_for = None
    db.add(row)
    db.flush()
    return row


def start_today(db: Session, user: User) -> CyclePeriod:
    return add_period(db, user, clock.today(), None)


def end_today(db: Session, user: User) -> CyclePeriod:
    today = clock.today()
    _settings_required(db, user)
    ongoing = (
        db.query(CyclePeriod)
        .filter(CyclePeriod.user_id == user.id, CyclePeriod.end_date.is_(None))
        .order_by(CyclePeriod.start_date.desc())
        .first()
    )
    if ongoing is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "There is no period in progress to end.")
    _validate_dates(ongoing.start_date, today, today)
    ongoing.end_date = today
    return ongoing


def _owned_period(db: Session, user: User, period_id: int) -> CyclePeriod:
    row = db.query(CyclePeriod).filter(CyclePeriod.id == period_id, CyclePeriod.user_id == user.id).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Period not found.")
    return row


def update_period(
    db: Session, user: User, period_id: int, start: date, end: date | None, gap_flag: str | None = None
) -> CyclePeriod:
    cfg = _settings_required(db, user)
    row = _owned_period(db, user, period_id)
    _place(db, user.id, cfg.usual_period_length, start, end, clock.today(), exclude_id=row.id)
    row.start_date, row.end_date = start, end
    if gap_flag is not None:
        row.gap_flag = gap_flag
    db.flush()
    return row


def delete_period(db: Session, user: User, period_id: int) -> None:
    db.delete(_owned_period(db, user, period_id))


def periods_query(db: Session, user: User):
    return db.query(CyclePeriod).filter(CyclePeriod.user_id == user.id).order_by(CyclePeriod.start_date.desc())


# --- daily logs ----------------------------------------------------------------------------------------------------


def get_log(db: Session, user: User, day: date) -> CycleDayLog | None:
    return db.query(CycleDayLog).filter(CycleDayLog.user_id == user.id, CycleDayLog.log_date == day).first()


def save_log(
    db: Session,
    user: User,
    day: date,
    flow: str | None,
    symptoms: list[str],
    moods: list[str],
    temperature_c: float | None,
    note: str | None,
    extras: dict | None = None,
) -> CycleDayLog | None:
    """Create or replace the log of one day. An empty log removes the day (returns None)."""
    if day > clock.today():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "You cannot log a day in the future.")
    note = (note or "").strip() or None
    row = get_log(db, user, day)
    extras = {k: v for k, v in (extras or {}).items() if k in EXTRA_KEYS and v is not None}
    if flow is None and not symptoms and not moods and temperature_c is None and note is None and not extras:
        if row is not None:
            db.delete(row)
        return None
    if row is None:
        row = CycleDayLog(user_id=user.id, log_date=day)
        db.add(row)
    row.flow, row.symptoms, row.moods, row.temperature_c, row.note = flow, symptoms, moods, temperature_c, note
    row.extras = extras or None
    db.flush()
    return row


# --- late period answer and insights --------------------------------------------------------------------------------


def late_choice(db: Session, user: User, choice: str) -> CycleSettings:
    """Her answer when the period is 7 or more days late. 'missed' and 'forgot' make the next logged period flag the
    gap so it never enters the average. 'pregnant_possible' changes nothing in the numbers. Caller commits."""
    cfg = _settings_required(db, user)
    today = clock.today()
    status_now = cycle_rules.today_status(
        spans(period_rows(db, user.id)), cfg.usual_cycle_length, cfg.usual_period_length, today
    )
    if not status_now.late_needs_answer:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your period is not 7 or more days late.")
    prediction = cycle_rules.predict(
        [p for p in spans(period_rows(db, user.id)) if p.start <= today], cfg.usual_cycle_length
    )
    cfg.late_choice = choice
    cfg.late_choice_for = prediction.next_period if prediction else None
    audit.record(db, user, "cycle.late_choice", patient_id=user.id, target_type="cycle", commit=False)
    return cfg


def insights(db: Session, user: User) -> dict:
    """Cycle lengths for the chart, the symptoms she logs most in each phase, and a short tip per phase."""
    today = clock.today()
    cfg = _settings_required(db, user)
    rows = period_rows(db, user.id)
    periods = spans(rows)
    paused = is_paused(user, today)
    kept = {(c.start, c.length) for c in cycle_rules.valid_cycles(periods)}
    lengths = [
        {"start": c.start, "length": c.length, "counted": (c.start, c.length) in kept}
        for c in cycle_rules.cycles_from(periods)
        if cycle_rules.MIN_CYCLE_DAYS <= c.length <= cycle_rules.MAX_CYCLE_DAYS
    ][-12:]
    logs = [
        (r.log_date, list(r.symptoms or []))
        for r in db.query(CycleDayLog.log_date, CycleDayLog.symptoms).filter(CycleDayLog.user_id == user.id)
        if r.symptoms
    ]
    found = cycle_rules.symptoms_by_phase(logs, periods, cfg.usual_cycle_length, cfg.usual_period_length)
    phase = None if paused else cycle_rules.phase_on(today, periods, cfg.usual_cycle_length, cfg.usual_period_length)
    status_now = cycle_rules.today_status(periods, cfg.usual_cycle_length, cfg.usual_period_length, today)
    if status_now.kind == "period_late":
        phase = "late"
    return {
        "paused": paused,
        "cycle_lengths": lengths,
        "symptoms_by_phase": {p: [{"symptom": s, "days": n} for s, n in items] for p, items in found.items()},
        "tips": cycle_rules.PHASE_TIPS,
        "current_phase": phase,
        "note": PAUSED_NOTE if paused else ADVISORY_NOTE,
    }


# --- erase everything ----------------------------------------------------------------------------------------------


def delete_all(db: Session, user: User) -> None:
    """Erase settings, periods and daily logs at once, and write an audit row (a label, no data). Caller commits."""
    for model in (CycleDayLog, CyclePeriod, CycleSettings):
        db.query(model).filter(model.user_id == user.id).delete(synchronize_session=False)
    audit.record(db, user, "cycle.delete_all", patient_id=user.id, target_type="cycle", commit=False)


# --- what a doctor may see -----------------------------------------------------------------------------------------


def doctor_summary(db: Session, doctor: User, patient: User) -> dict:
    """A summary only: last period, averages, regularity and warnings. Never daily logs, symptoms, moods or notes.
    Returned only while she has switched sharing on; every view is audited either way."""
    if not is_female_patient(patient):
        return {"shared": False}  # the feature does not apply to this patient: nothing to audit
    cfg = get_settings(db, patient.id)
    shared = bool(cfg and cfg.share_with_doctors)
    audit.record(
        db,
        doctor,
        "cycle.summary_view",
        patient_id=patient.id,
        target_type="cycle",
        detail="cycle summary" if shared else "cycle summary (not shared)",
        commit=False,
    )
    if not shared or cfg is None:
        return {"shared": False}
    today = clock.today()
    rows = period_rows(db, patient.id)
    periods = spans(rows)
    out: dict = {
        "shared": True,
        "last_period_start": rows[-1].start_date if rows else None,
        "averages": asdict(cycle_rules.averages(periods, today, _age(patient, today))),
        "warnings": [],
        "note": ADVISORY_NOTE,
    }
    if is_paused(patient, today):
        out["paused"] = True
        out["note"] = PAUSED_NOTE
        return out
    heavy = heavy_days_by_period(db, patient.id, rows, today)
    found = cycle_rules.warnings(periods, heavy, today, _age(patient, today), cfg.usual_cycle_length)
    out["warnings"] = [asdict(w) for w in found]
    return out
