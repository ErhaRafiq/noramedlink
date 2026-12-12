"""The health tracker (blood pressure, blood sugar, weight and BMI): storing readings and building what the pages show.

The rules (categories, warnings, statistics) are in `services/vitals_rules.py`; weight and height stay in
`patient_body_measurements` (`services/body_record.py`), which this module only reads. The older free-text
`vitals` rows ("120/80 mmHg", "110 mg/dL") are read as well: a row that cannot be read as numbers is skipped.

Privacy: nothing here is sent to an AI model or any outside service. Only the patient reads her own readings. A
doctor gets `doctor_summary` only (numbers and categories, never a note), and only while an access grant is active
AND the patient's sharing switch is on (on by default: the one-time code is her consent). Every doctor view is
audited, and so is every use of the switch. Audit rows hold labels only, never a reading.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, replace
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from models import User, VitalReading, Vitals, VitalsSettings
from services import audit, body_record, clock, pregnancy, vitals_rules
from services import body_measurements as bm
from services.profiles import age_on

MAX_READINGS = 5000  # per patient: a guard against a runaway client
HISTORY_ROWS = 500  # newest rows of each kind read for the page (the oldest are far outside every window)
FUTURE_SLACK = timedelta(minutes=5)
TREND_DAYS = (7, 30, 90)
KINDS = ("bp", "sugar", "weight")
SUMMARY_DAYS = 30


# --- settings ------------------------------------------------------------------------------------------------------


def get_settings(db: Session, user_id: int) -> VitalsSettings | None:
    return db.query(VitalsSettings).filter(VitalsSettings.user_id == user_id).first()


def settings_out(row: VitalsSettings | None) -> dict:
    """No row means the defaults: sharing on (her access code is the consent), no reminders."""
    if row is None:
        return {"share_with_doctors": True, "remind_bp": False, "remind_sugar": False, "remind_weight": False}
    return {
        "share_with_doctors": row.share_with_doctors,
        "remind_bp": row.remind_bp,
        "remind_sugar": row.remind_sugar,
        "remind_weight": row.remind_weight,
    }


def is_sharing(db: Session, user_id: int) -> bool:
    row = get_settings(db, user_id)
    return True if row is None else bool(row.share_with_doctors)


def sharing_off_ids(db: Session, user_ids: list[int]) -> set[int]:
    """Which of these patients switched sharing off (one query)."""
    if not user_ids:
        return set()
    rows = (
        db.query(VitalsSettings.user_id)
        .filter(VitalsSettings.user_id.in_(user_ids), VitalsSettings.share_with_doctors.is_(False))
        .all()
    )
    return {r[0] for r in rows}


def save_settings(
    db: Session, user: User, share: bool, remind_bp: bool, remind_sugar: bool, remind_weight: bool
) -> None:
    """Caller commits. The sharing switch is audited when it changes."""
    row = get_settings(db, user.id)
    before = True if row is None else row.share_with_doctors
    if row is None:
        row = VitalsSettings(user_id=user.id)
        db.add(row)
    row.share_with_doctors = share
    row.remind_bp = remind_bp
    row.remind_sugar = remind_sugar
    row.remind_weight = remind_weight
    if share != before:
        audit.record(
            db, user, "vitals.sharing_on" if share else "vitals.sharing_off", patient_id=user.id, target_type="vitals",
            commit=False,
        )  # fmt: skip


# --- reading the data ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Entry:
    """One reading, from the new table or from an earlier free-text row (id None, `earlier` True)."""

    id: int | None
    kind: str
    at: datetime
    systolic: int | None = None
    diastolic: int | None = None
    value: float | None = None
    context: str | None = None
    note: str | None = None
    earlier: bool = False


_BP_TEXT = re.compile(r"(\d{2,3})\s*/\s*(\d{2,3})")
_NUMBER = re.compile(r"(\d{1,3}(?:\.\d+)?)")


def _parse_bp(text: str) -> tuple[int, int] | None:
    match = _BP_TEXT.search(text or "")
    if not match:
        return None
    high, low = int(match.group(1)), int(match.group(2))
    return (high, low) if 50 <= high <= 300 and 30 <= low <= 200 and high > low else None


def _parse_sugar(text: str) -> float | None:
    match = _NUMBER.search(text or "")
    if not match:
        return None
    value = float(match.group(1))
    return value if 20 <= value <= 600 else None


def _aware(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=clock.now().tzinfo)


def entries(db: Session, user_id: int, kind: str) -> list[Entry]:
    """Every readable reading of one kind, oldest first: the tracker's rows plus the earlier free-text ones."""
    out: list[Entry] = []
    for row in (
        db.query(VitalReading)
        .filter(VitalReading.user_id == user_id, VitalReading.kind == kind)
        .order_by(VitalReading.measured_at.desc(), VitalReading.id.desc())
        .limit(HISTORY_ROWS)
    ):
        out.append(
            Entry(
                row.id,
                kind,
                _aware(row.measured_at),
                row.systolic,
                row.diastolic,
                row.glucose_mg_dl,
                row.context,
                row.note,
            )
        )
    for old in (
        db.query(Vitals).filter(Vitals.user_id == user_id).order_by(Vitals.created_at.desc()).limit(HISTORY_ROWS)
    ):
        at = _aware(old.created_at)
        if kind == "bp" and (pressure := _parse_bp(old.blood_pressure)):
            out.append(Entry(None, "bp", at, pressure[0], pressure[1], earlier=True))
        elif kind == "sugar" and (sugar := _parse_sugar(old.sugar_level)):
            out.append(Entry(None, "sugar", at, value=sugar, context="random", earlier=True))
    out.sort(key=lambda e: (e.at, e.id or 0))
    return out


def _bp_readings(rows: list[Entry]) -> list[vitals_rules.BpReading]:
    return [vitals_rules.BpReading(e.at, e.systolic or 0, e.diastolic or 0) for e in rows]


def _sugar_readings(rows: list[Entry]) -> list[vitals_rules.SugarReading]:
    return [vitals_rules.SugarReading(e.at, e.value or 0.0, e.context or "random") for e in rows]


def reading_out(entry: Entry, paused: bool = False, with_note: bool = True) -> dict:
    category = None
    if not paused:
        if entry.kind == "bp":
            category = vitals_rules.bp_category(entry.systolic or 0, entry.diastolic or 0)
        else:
            category = vitals_rules.sugar_category(entry.value or 0.0, entry.context or "random")
    return {
        "id": entry.id,
        "kind": entry.kind,
        "systolic": entry.systolic,
        "diastolic": entry.diastolic,
        "glucose_mg_dl": entry.value if entry.kind == "sugar" else None,
        "context": entry.context,
        "context_label": vitals_rules.SUGAR_CONTEXT_LABELS.get(entry.context or "") if entry.kind == "sugar" else None,
        "measured_at": entry.at,
        "note": entry.note if with_note else None,
        "earlier_entry": entry.earlier,
        "category": asdict(category) if category else None,
    }


def row_out(row: VitalReading) -> dict:
    entry = Entry(
        row.id, row.kind, _aware(row.measured_at), row.systolic, row.diastolic, row.glucose_mg_dl, row.context, row.note
    )
    return reading_out(entry)


# --- who she is ----------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Person:
    age: int | None
    pregnant: bool
    today: date

    @property
    def paused_note(self) -> str | None:
        """Why the blood pressure and sugar categories are not shown, in words."""
        if self.pregnant:
            return vitals_rules.PREGNANCY_NOTE
        if self.age is not None and self.age < vitals_rules.ADULT_AGE:
            return vitals_rules.UNDER_18_NOTE
        return None


def person_for(user: User) -> Person:
    profile = user.patient_profile
    today = clock.today()
    age = age_on(profile.date_of_birth, today) if profile and profile.date_of_birth else None
    return Person(age, pregnancy.state_for(profile, today).pregnant, today)


def _local_day(moment: datetime) -> date:
    return clock.today(moment)


def _warnings(found: list[vitals_rules.Warning], paused: bool) -> list[dict]:
    """While the ranges do not apply (pregnancy, under 18) only the urgent lines stay."""
    return [asdict(w) for w in found if not paused or w.level == "urgent"]


# --- the pages -----------------------------------------------------------------------------------------------------


def _tracker_today(rows: list[Entry], person: Person, kind: str) -> dict:
    paused = person.paused_note is not None
    last = rows[-1] if rows else None
    found = (
        vitals_rules.bp_warnings(_bp_readings(rows))
        if kind == "bp"
        else vitals_rules.sugar_warnings(_sugar_readings(rows))
    )
    return {
        "last": reading_out(last, paused) if last else None,
        "logged_today": bool(last and _local_day(last.at) == person.today),
        "warnings": _warnings(found, paused),
        "paused_note": person.paused_note,
    }


def _weight_today(db: Session, user: User, person: Person) -> dict:
    rows = body_record.rows_for(db, user.id)
    weights = bm.readings(rows, "weight_kg")
    height = bm.latest(bm.readings(rows, "height_cm"))
    last = bm.latest(weights)
    number = bm.bmi(last.value if last else None, height.value if height else None)
    band = vitals_rules.bmi_band(number, person.age, person.pregnant)
    note = None
    if number is not None and band is None:
        note = bm.bmi_category_note(person.age, person.pregnant)
    found = vitals_rules.weight_warnings(weights)
    if height:
        bmis = [b for w in weights[-2:] if (b := bm.bmi(w.value, height.value)) is not None]
        found += vitals_rules.bmi_warnings(bmis, person.age, person.pregnant)
    return {
        "last_kg": last.value if last else None,
        "last_date": last.measured_on if last else None,
        "height_cm": height.value if height else None,
        "bmi": number,
        "band": asdict(band) if band else None,
        "band_note": note,
        "logged_today": bool(last and last.measured_on == person.today),
        "warnings": [asdict(w) for w in found],
    }


def overview(db: Session, user: User) -> dict:
    person = person_for(user)
    return {
        "pregnant": person.pregnant,
        "pregnancy_note": vitals_rules.PREGNANCY_NOTE if person.pregnant else None,
        "advisory_note": vitals_rules.ADVISORY_NOTE,
        "settings": settings_out(get_settings(db, user.id)),
        "bp": _tracker_today(entries(db, user.id, "bp"), person, "bp"),
        "sugar": _tracker_today(entries(db, user.id, "sugar"), person, "sugar"),
        "weight": _weight_today(db, user, person),
    }


def _window(rows: list[Entry], days: int, now: datetime) -> list[Entry]:
    since = now - timedelta(days=days)
    return [e for e in rows if e.at >= since]


def _stats_out(stats: vitals_rules.Stats, paused: bool = False) -> dict:
    stats = replace(stats, percent_in_range=None) if paused else stats
    return asdict(stats)


def trend(db: Session, user: User, kind: str, days: int) -> dict:
    if kind not in KINDS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose bp, sugar or weight.")
    if days not in TREND_DAYS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose 7, 30 or 90 days.")
    person = person_for(user)
    now = clock.now()
    if kind == "weight":
        rows = body_record.rows_for(db, user.id)
        weights = bm.readings(rows, "weight_kg")
        height = bm.latest(bm.readings(rows, "height_cm"))
        since = person.today - timedelta(days=days)
        inside = [w for w in weights if w.measured_on >= since]
        stats = vitals_rules.weight_stats(
            [w.value for w in inside], height.value if height else None, person.age, person.pregnant
        )
        points = [
            {"at": datetime.combine(w.measured_on, time(12, 0), tzinfo=clock.zone()), "value": w.value} for w in inside
        ]
        note = "Pregnancy: BMI is paused. Your weight is still recorded." if person.pregnant else None
        return {"kind": kind, "days": days, "points": points, "stats": _stats_out(stats), "paused_note": note}
    paused = person.paused_note is not None
    inside = _window(entries(db, user.id, kind), days, now)
    if kind == "bp":
        stats = vitals_rules.bp_stats(_bp_readings(inside))
    else:
        stats = vitals_rules.sugar_stats(_sugar_readings(inside))
    points = [
        {
            "at": e.at,
            "systolic": e.systolic,
            "diastolic": e.diastolic,
            "value": e.value,
            "context": e.context,
        }
        for e in inside
    ]
    return {
        "kind": kind,
        "days": days,
        "points": points,
        "stats": _stats_out(stats, paused),
        "paused_note": person.paused_note,
    }


# --- writing readings ----------------------------------------------------------------------------------------------


def _check_time(moment: datetime | None) -> datetime:
    now = clock.now()
    moment = _aware(moment) if moment else now
    if moment > now + FUTURE_SLACK:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A reading cannot be in the future.")
    return moment


def readings_query(db: Session, user_id: int, kind: str | None):
    query = db.query(VitalReading).filter(VitalReading.user_id == user_id)
    if kind:
        query = query.filter(VitalReading.kind == kind)
    return query.order_by(VitalReading.measured_at.desc(), VitalReading.id.desc())


def add_reading(db: Session, user: User, data: dict) -> VitalReading:
    """Caller commits. `data` was validated by the request model; the time is checked here."""
    count = db.query(func.count(VitalReading.id)).filter(VitalReading.user_id == user.id).scalar() or 0
    if count >= MAX_READINGS:
        raise HTTPException(status.HTTP_409_CONFLICT, "You have reached the limit of saved readings. Remove old ones.")
    row = VitalReading(user_id=user.id, **{**data, "measured_at": _check_time(data.get("measured_at"))})
    db.add(row)
    db.flush()
    return row


def get_row(db: Session, user_id: int, row_id: int) -> VitalReading:
    row = db.query(VitalReading).filter(VitalReading.id == row_id, VitalReading.user_id == user_id).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reading not found.")
    return row


def update_reading(db: Session, user: User, row_id: int, data: dict) -> VitalReading:
    row = get_row(db, user.id, row_id)
    if data["kind"] != row.kind:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "A reading's type cannot change. Remove it and add a new one."
        )
    row.systolic = data.get("systolic")
    row.diastolic = data.get("diastolic")
    row.glucose_mg_dl = data.get("glucose_mg_dl")
    row.context = data.get("context")
    row.note = data.get("note")
    row.measured_at = _check_time(data.get("measured_at") or row.measured_at)
    db.flush()
    return row


def delete_reading(db: Session, user: User, row_id: int) -> None:
    db.delete(get_row(db, user.id, row_id))


def delete_all(db: Session, user: User) -> None:
    """Erase the readings, the earlier free-text ones and the settings at once, and write an audit row (a label, no
    data). Weight and height stay: they are part of the health record that dose checks use (remove them there)."""
    for model, column in (
        (VitalReading, VitalReading.user_id),
        (Vitals, Vitals.user_id),
        (VitalsSettings, VitalsSettings.user_id),
    ):
        db.query(model).filter(column == user.id).delete(synchronize_session=False)
    audit.record(db, user, "vitals.delete_all", patient_id=user.id, target_type="vitals", commit=False)


# --- what a doctor may see -----------------------------------------------------------------------------------------


def _doctor_tracker(rows: list[Entry], person: Person, kind: str) -> dict:
    paused = person.paused_note is not None
    inside = _window(rows, SUMMARY_DAYS, clock.now())
    stats = (
        vitals_rules.bp_stats(_bp_readings(inside))
        if kind == "bp"
        else vitals_rules.sugar_stats(_sugar_readings(inside))
    )
    today = _tracker_today(rows, person, kind)
    return {
        "last": reading_out(rows[-1], paused, with_note=False) if rows else None,
        "stats": _stats_out(stats, paused),
        "warnings": today["warnings"],
    }


def doctor_summary(db: Session, doctor: User, patient: User) -> dict:
    """The last reading, 30-day statistics and warnings for blood pressure and sugar. No notes. Returned only while
    sharing is on. A view is audited either way (one row per 10 minutes for the same view, as record views are, so
    a busy dashboard cannot push other entries out of the patient's access history)."""
    shared = is_sharing(db, patient.id)
    audit.record(
        db, doctor, "vitals.summary_view", patient_id=patient.id, target_type="vitals",
        detail="vitals summary" if shared else "vitals summary (not shared)", once_per=audit.VIEW_WINDOW, commit=False,
    )  # fmt: skip
    if not shared:
        return {"shared": False}
    person = person_for(patient)
    return {
        "shared": True,
        "pregnant": person.pregnant,
        "paused_note": person.paused_note,
        "bp": _doctor_tracker(entries(db, patient.id, "bp"), person, "bp"),
        "sugar": _doctor_tracker(entries(db, patient.id, "sugar"), person, "sugar"),
        "days": SUMMARY_DAYS,
        "note": vitals_rules.ADVISORY_NOTE,
    }


def latest_for_doctors(db: Session, patient_ids: list[int]) -> dict[int, dict]:
    """The newest blood pressure and sugar of each patient, for the doctor's patient list (three queries in all):
    the tracker's rows and the earlier free-text ones, whichever is newer. Callers pass only patients who share."""
    if not patient_ids:
        return {}
    found: dict[int, dict] = {}

    def keep(pid: int, key: str, text: str, at: datetime) -> None:
        slot = found.setdefault(pid, {"at": at})
        if key not in slot or at > slot[key + "_at"]:
            slot[key], slot[key + "_at"] = text, at
        if at > slot["at"]:
            slot["at"] = at

    newest = (
        db.query(VitalReading.user_id, VitalReading.kind, func.max(VitalReading.measured_at).label("at"))
        .filter(VitalReading.user_id.in_(patient_ids))
        .group_by(VitalReading.user_id, VitalReading.kind)
        .subquery()
    )
    for row in db.query(VitalReading).join(
        newest,
        (VitalReading.user_id == newest.c.user_id)
        & (VitalReading.kind == newest.c.kind)
        & (VitalReading.measured_at == newest.c.at),
    ):
        text = f"{row.systolic}/{row.diastolic} mmHg" if row.kind == "bp" else f"{row.glucose_mg_dl:g} mg/dL"
        keep(row.user_id, "bp" if row.kind == "bp" else "sugar", text, _aware(row.measured_at))
    old_newest = (
        db.query(Vitals.user_id, func.max(Vitals.created_at).label("at"))
        .filter(Vitals.user_id.in_(patient_ids))
        .group_by(Vitals.user_id)
        .subquery()
    )
    for old in db.query(Vitals).join(
        old_newest, (Vitals.user_id == old_newest.c.user_id) & (Vitals.created_at == old_newest.c.at)
    ):
        at = _aware(old.created_at)
        keep(old.user_id, "bp", old.blood_pressure, at)
        keep(old.user_id, "sugar", old.sugar_level, at)
    return found
