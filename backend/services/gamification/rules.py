"""The scoring rules of the visit-streak game. Pure: no database, no clock, no randomness.

Principles (approved):
- Points are only ever added. A missed visit or a late start earns nothing; nothing is subtracted.
- No random prizes: every reward is written down here and shown to the person beforehand.
- Nothing rewards medical content (diagnoses, tests, prescriptions): a visit scores the same however it went.
"""

from datetime import datetime, timedelta

# --- patient ---
BOOK = 20
CHECKIN = 50
MORNING_EXTRA = 50  # a morning slot (before 10:00 clinic time) doubles the check-in
MORNING_BEFORE_HOUR = 10
MILESTONES = (3, 5, 10)
MILESTONE_BONUS = 100
CHECKIN_REWARD = 25
FREEZE_EVERY = 4  # every 4th check-in gives a streak freeze instead of the 25 points
MAX_FREEZES = 2
START_FREEZES = 1
CHECKIN_OPENS_BEFORE = timedelta(minutes=30)
CHECKIN_CLOSES_AFTER = timedelta(minutes=15)
MISSED_AFTER = timedelta(hours=24)  # a booked visit nobody closed counts as missed this long after its end

# --- doctor ---
START_ON_TIME = 30
COMPLETE = 40
FULL_DAY = 150
START_OPENS_BEFORE = timedelta(minutes=15)

PATIENT_LEVELS = (0, 150, 400, 800, 1400, 2200, 3200)
DOCTOR_LEVELS = (0, 1000, 2500, 4500, 7000, 10000)
DOCTOR_LEVEL_NAMES = ("Intern", "Resident", "Trusted healer", "Clinic star", "Legend", "Hall of fame")

PATIENT_BADGES = {
    "first_visit": "First visit",
    "three_in_row": "3 in a row",
    "early_bird": "Early bird",
    "five_streak": "5 streak",
}
DOCTOR_BADGES = {
    "on_time_pro": "On-time pro",
    "perfect_day": "Perfect day",
    "week_streak": "Week streak",
    "hundred_patients": "100 patients",
}
ON_TIME_PRO_STARTS = 10
WEEK_STREAK_DAYS = 7
HUNDRED_PATIENTS = 100


def level_info(score: int, thresholds: tuple[int, ...]) -> dict:
    """Level number (from 1), the score where it starts, the next threshold and progress toward it (0 to 1)."""
    score = max(0, score)
    index = max(i for i, floor in enumerate(thresholds) if score >= floor)
    floor = thresholds[index]
    nxt = thresholds[index + 1] if index + 1 < len(thresholds) else None
    progress = 1.0 if nxt is None else (score - floor) / (nxt - floor)
    return {
        "level": index + 1,
        "floor": floor,
        "next": nxt,
        "to_next": None if nxt is None else nxt - score,
        "progress": round(progress, 4),
    }


def level_up(before: int, after: int, thresholds: tuple[int, ...]) -> bool:
    return level_info(after, thresholds)["level"] > level_info(before, thresholds)["level"]


def checkin_window(start: datetime) -> tuple[datetime, datetime]:
    return start - CHECKIN_OPENS_BEFORE, start + CHECKIN_CLOSES_AFTER


def can_check_in(now: datetime, start: datetime) -> bool:
    opens, closes = checkin_window(start)
    return opens <= now <= closes


def is_morning(local_start: datetime) -> bool:
    return local_start.hour < MORNING_BEFORE_HOUR


def checkin_points(local_start: datetime) -> int:
    return CHECKIN + (MORNING_EXTRA if is_morning(local_start) else 0)


def streak_after_checkin(streak: int) -> int:
    return streak + 1


def milestone_bonus(streak: int) -> int:
    return MILESTONE_BONUS if streak in MILESTONES else 0


def streak_after_miss(streak: int, freezes: int) -> tuple[int, int, bool]:
    """(new streak, new freezes, freeze used). A freeze is used up instead of resetting the streak."""
    if streak <= 0:
        return 0, freezes, False
    if freezes > 0:
        return streak, freezes - 1, True
    return 0, freezes, False


def checkin_reward(checkin_number: int, freezes: int) -> dict:
    """The reward for the Nth check-in (1-based): a streak freeze every 4th (if there is room), otherwise 25 points."""
    if checkin_number % FREEZE_EVERY == 0 and freezes < MAX_FREEZES:
        return {"kind": "freeze", "points": 0}
    return {"kind": "points", "points": CHECKIN_REWARD}


def started_on_time(started: datetime, booked: datetime) -> bool:
    return started <= booked


def start_window_open(now: datetime, start: datetime, end: datetime) -> bool:
    return start - START_OPENS_BEFORE <= now <= end + timedelta(hours=2)


def day_is_finished(statuses: list[str]) -> bool:
    """A clinic day is finished when no booked visit is left open and at least one was completed.
    A patient who did not come (NO_SHOW) does not count against the doctor; a cancelled visit is not a visit."""
    live = [s.upper() for s in statuses if s.upper() != "CANCELLED"]
    return bool(live) and all(s in ("COMPLETED", "NO_SHOW") for s in live) and "COMPLETED" in live


def patient_badges(*, checkins: int, best_streak: int, morning_checkins: int) -> set[str]:
    earned = set()
    if checkins >= 1:
        earned.add("first_visit")
    if best_streak >= 3:
        earned.add("three_in_row")
    if morning_checkins >= 1:
        earned.add("early_bird")
    if best_streak >= 5:
        earned.add("five_streak")
    return earned


def doctor_badges(*, on_time_starts: int, perfect_days: int, best_clinic_streak: int, patients_seen: int) -> set[str]:
    earned = set()
    if on_time_starts >= ON_TIME_PRO_STARTS:
        earned.add("on_time_pro")
    if perfect_days >= 1:
        earned.add("perfect_day")
    if best_clinic_streak >= WEEK_STREAK_DAYS:
        earned.add("week_streak")
    if patients_seen >= HUNDRED_PATIENTS:
        earned.add("hundred_patients")
    return earned
