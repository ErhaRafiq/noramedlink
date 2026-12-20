"""Doctor availability and bookable slots (Module 5 FE-2, Module 1 FE-3).

A doctor publishes weekly windows (for example Monday 09:00 to 13:00, 30-minute slots). Patients book
one of the slots cut from those windows. A slot is open only if it is in the future (with a short lead
time), within the booking horizon, and not already taken by a live appointment of that doctor.

Times are stored in UTC. Windows and days are in clinic time: the zone is APP_TIMEZONE (default Asia/Karachi),
read through services/clock.py so tests can move the clock.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from itertools import pairwise

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from config import settings
from models import Appointment, DoctorAvailability, DoctorProfile
from services import clock

CLINIC_TZ = clock.zone()
CLINIC_TZ_NAME = settings.app_timezone
LEAD_MINUTES = 30  # a slot sooner than this from now cannot be booked
HORIZON_DAYS = 30  # how far ahead booking is open
SLOT_CHOICES = (10, 15, 20, 30, 45, 60)
GAP_CHOICES = (0, 5, 10)
DEFAULT_SLOT_MINUTES = 10
MAX_WINDOWS_PER_DAY = 4


@dataclass(frozen=True)
class Slot:
    start: datetime  # UTC
    end: datetime  # UTC
    available: bool

    @property
    def minutes(self) -> int:
        return int((self.end - self.start).total_seconds() // 60)


@dataclass(frozen=True)
class Window:
    """A weekly window as slot maths reads it: the doctor's ONE appointment length and gap, not a per-window value."""

    weekday: int
    start_time: time
    end_time: time
    slot_minutes: int
    gap_minutes: int = 0


class SlotUnavailable(Exception):
    """The requested time is not an open slot for this doctor."""


def now_utc() -> datetime:
    return clock.now()


def clinic_date(moment: datetime) -> date:
    return moment.astimezone(CLINIC_TZ).date()


def _at(day: date, at: time) -> datetime:
    return datetime.combine(day, at, tzinfo=CLINIC_TZ).astimezone(UTC)


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _overlaps(start: datetime, end: datetime, taken: list[tuple[datetime, int]]) -> bool:
    return any(
        start < as_utc(t_start) + timedelta(minutes=minutes) and as_utc(t_start) < end for t_start, minutes in taken
    )


def day_slots(windows: list[Window], day: date, taken: list[tuple[datetime, int]], now: datetime) -> list[Slot]:
    """Every slot of one clinic day, each marked open or not."""
    earliest = now + timedelta(minutes=LEAD_MINUTES)
    latest = now + timedelta(days=HORIZON_DAYS)
    slots: list[Slot] = []
    for window in sorted((w for w in windows if w.weekday == day.weekday()), key=lambda w: w.start_time):
        cursor, close = _at(day, window.start_time), _at(day, window.end_time)
        step = timedelta(minutes=window.slot_minutes)
        gap = timedelta(minutes=getattr(window, "gap_minutes", 0))  # a raw row has no gap
        while cursor + step <= close:
            end = cursor + step
            open_ = earliest <= cursor <= latest and not _overlaps(cursor, end, taken)
            slots.append(Slot(cursor, end, open_))
            cursor = end + gap  # the gap between patients is idle time, never a bookable slot
    return slots


def _live(db: Session, doctor_ids: list[int], start: datetime, end: datetime, ignore_id: int | None = None):
    query = db.query(Appointment.doctor_id, Appointment.date, Appointment.duration_minutes).filter(
        Appointment.doctor_id.in_(doctor_ids),
        Appointment.status != "CANCELLED",
        Appointment.date >= start - timedelta(hours=3),
        Appointment.date < end,
    )
    if ignore_id is not None:
        query = query.filter(Appointment.id != ignore_id)
    return query.all()


def windows_of(db: Session, doctor_ids: list[int], *, light: bool = False) -> dict[int, list[Window]]:
    """Each doctor's weekly windows, cut with the doctor's one appointment length and gap (doctor_profiles). A doctor
    with no profile row falls back to the length stored on the window itself. Plain rows are read, not model objects,
    because the directory reads hundreds of doctors at once."""
    del light  # kept for callers: both modes read plain columns now
    grouped: dict[int, list[Window]] = {doctor_id: [] for doctor_id in doctor_ids}
    if not doctor_ids:
        return grouped
    settings_by_doctor = {
        user_id: (minutes, gap)
        for user_id, minutes, gap in db.query(
            DoctorProfile.user_id, DoctorProfile.appointment_minutes, DoctorProfile.gap_minutes
        ).filter(DoctorProfile.user_id.in_(doctor_ids))
    }
    rows = db.query(
        DoctorAvailability.doctor_id,
        DoctorAvailability.weekday,
        DoctorAvailability.start_time,
        DoctorAvailability.end_time,
        DoctorAvailability.slot_minutes,
    ).filter(DoctorAvailability.doctor_id.in_(doctor_ids))
    for row in rows:
        minutes, gap = settings_by_doctor.get(row.doctor_id, (row.slot_minutes, 0))
        grouped[row.doctor_id].append(Window(row.weekday, row.start_time, row.end_time, minutes, gap))
    return grouped


def slots_range(
    db: Session, doctor_id: int, first_day: date, days: int, now: datetime | None = None, ignore_id: int | None = None
) -> list[tuple[date, list[Slot]]]:
    now = now or now_utc()
    windows = windows_of(db, [doctor_id])[doctor_id]
    start = _at(first_day, time(0, 0))
    end = start + timedelta(days=days)
    taken = [(when, minutes) for _, when, minutes in _live(db, [doctor_id], start, end, ignore_id)]
    return [
        (first_day + timedelta(days=n), day_slots(windows, first_day + timedelta(days=n), taken, now))
        for n in range(days)
    ]


def find_open_slot(db: Session, doctor_id: int, start: datetime, ignore_id: int | None = None) -> Slot:
    """The open slot beginning exactly at `start`, or SlotUnavailable."""
    start = as_utc(start)
    day = clinic_date(start)
    for _, slots in slots_range(db, doctor_id, day, 1, ignore_id=ignore_id):
        for slot in slots:
            if slot.start == start:
                if slot.available:
                    return slot
                raise SlotUnavailable("That time has just been taken or is too soon. Please choose another slot.")
    raise SlotUnavailable("The doctor does not see patients at that time. Please choose one of the listed slots.")


def directory_availability(
    db: Session,
    doctor_ids: list[int],
    now: datetime | None = None,
    look_ahead_days: int = 14,
    windows: dict[int, list[Window]] | None = None,
) -> dict[int, tuple[bool, datetime | None]]:
    """For each doctor: is a slot open today (clinic time), and the first open slot in the next days.
    `windows` is the result of windows_of for the same doctors, when the caller already has it (saves a second read)."""
    now = now or now_utc()
    if not doctor_ids:
        return {}
    windows = windows if windows is not None else windows_of(db, doctor_ids)
    today = clinic_date(now)
    start = _at(today, time(0, 0))
    end = start + timedelta(days=look_ahead_days)
    taken: dict[int, list[tuple[datetime, int]]] = {doctor_id: [] for doctor_id in doctor_ids}
    for doctor_id, when, minutes in _live(db, doctor_ids, start, end):
        taken[doctor_id].append((when, minutes))
    result: dict[int, tuple[bool, datetime | None]] = {}
    for doctor_id in doctor_ids:
        open_today, first_open = False, None
        for n in range(look_ahead_days):
            day = today + timedelta(days=n)
            free = [s for s in day_slots(windows[doctor_id], day, taken[doctor_id], now) if s.available]
            if free:
                open_today, first_open = n == 0, free[0].start
                break
        result[doctor_id] = (open_today, first_open)
    return result


# --- weekly schedule ----------------------------------------------------------------------------


@dataclass(frozen=True)
class WindowInput:
    weekday: int
    start_time: time
    end_time: time
    slot_minutes: int


def validate_windows(windows: list[WindowInput], length: int | None = None) -> None:
    """`length` is the doctor's one appointment length; without it each window is checked against its own value."""
    by_day: dict[int, list[WindowInput]] = {}
    for window in windows:
        slot = length or window.slot_minutes
        if not 0 <= window.weekday <= 6:
            raise ValueError("Weekday must be 0 (Monday) to 6 (Sunday).")
        if slot not in SLOT_CHOICES:
            raise ValueError(f"Appointments must be {', '.join(map(str, SLOT_CHOICES))} minutes long.")
        if window.end_time <= window.start_time:
            raise ValueError("Each window must end after it starts.")
        minutes = (
            (window.end_time.hour - window.start_time.hour) * 60 + window.end_time.minute - window.start_time.minute
        )
        if minutes < slot:
            raise ValueError("Each window must be long enough for at least one appointment.")
        by_day.setdefault(window.weekday, []).append(window)
    for day_windows in by_day.values():
        if len(day_windows) > MAX_WINDOWS_PER_DAY:
            raise ValueError(f"At most {MAX_WINDOWS_PER_DAY} windows a day.")
        ordered = sorted(day_windows, key=lambda w: w.start_time)
        for earlier, later in pairwise(ordered):
            if later.start_time < earlier.end_time:
                raise ValueError("Windows on the same day must not overlap.")


def doctor_settings(db: Session, doctor_id: int) -> tuple[int, int]:
    """The doctor's appointment length and gap (10 and 0 when there is no profile row)."""
    row = (
        db.query(DoctorProfile.appointment_minutes, DoctorProfile.gap_minutes)
        .filter(DoctorProfile.user_id == doctor_id)
        .first()
    )
    return (row[0], row[1]) if row else (DEFAULT_SLOT_MINUTES, 0)


def save_windows(
    db: Session,
    doctor_id: int,
    windows: list[WindowInput],
    appointment_minutes: int | None = None,
    gap_minutes: int | None = None,
) -> list[DoctorAvailability]:
    """Replace the doctor's weekly schedule, and the one appointment length and gap when given. Appointments already
    booked are never touched (each keeps the duration it was booked with)."""
    profile = db.query(DoctorProfile).filter(DoctorProfile.user_id == doctor_id).first()
    length = appointment_minutes or (profile.appointment_minutes if profile and not windows else None)
    if length is None and windows:
        length = windows[0].slot_minutes  # a caller that still sends a per-window length: the first one is used
    gap = gap_minutes if gap_minutes is not None else (profile.gap_minutes if profile else 0)
    try:
        validate_windows(windows, length)
        if gap not in GAP_CHOICES:
            raise ValueError(f"The gap between patients must be {', '.join(map(str, GAP_CHOICES))} minutes.")
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(error)) from error
    if profile is not None and length is not None:
        profile.appointment_minutes, profile.gap_minutes = length, gap
    db.query(DoctorAvailability).filter(DoctorAvailability.doctor_id == doctor_id).delete()
    rows = [
        DoctorAvailability(
            doctor_id=doctor_id,
            weekday=w.weekday,
            start_time=w.start_time.replace(second=0, microsecond=0),
            end_time=w.end_time.replace(second=0, microsecond=0),
            slot_minutes=length or w.slot_minutes,
        )
        for w in windows
    ]
    db.add_all(rows)
    db.commit()
    return sorted(rows, key=lambda r: (r.weekday, r.start_time))
