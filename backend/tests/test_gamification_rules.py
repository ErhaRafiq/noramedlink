"""The visit-streak rules: pure, no database."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

from services.gamification import rules

START = datetime(2026, 12, 21, 9, 0, tzinfo=UTC)


def test_a_doctor_who_starts_on_the_booked_minute_or_earlier_is_on_time():
    assert rules.started_on_time(START, START)
    assert rules.started_on_time(START - timedelta(minutes=5), START)


def test_a_late_start_is_not_on_time():
    assert not rules.started_on_time(START + timedelta(seconds=1), START)


def test_a_visit_can_be_started_from_15_minutes_before():
    end = START + timedelta(minutes=10)
    assert not rules.start_window_open(START - timedelta(minutes=16), START, end)
    assert rules.start_window_open(START - timedelta(minutes=15), START, end)
    assert rules.start_window_open(START + timedelta(minutes=30), START, end)


def test_check_in_is_open_from_30_minutes_before_to_15_after():
    assert not rules.can_check_in(START - timedelta(minutes=31), START)
    assert rules.can_check_in(START - timedelta(minutes=30), START)
    assert rules.can_check_in(START + timedelta(minutes=15), START)
    assert not rules.can_check_in(START + timedelta(minutes=16), START)


def test_a_morning_check_in_doubles_the_points():
    assert rules.checkin_points(datetime(2026, 12, 21, 9, 59)) == 100
    assert rules.checkin_points(datetime(2026, 12, 21, 10, 0)) == 50


def test_a_missed_visit_resets_the_streak():
    assert rules.streak_after_miss(4, 0) == (0, 0, False)


def test_a_streak_freeze_is_used_up_instead_of_resetting():
    assert rules.streak_after_miss(4, 1) == (4, 0, True)


def test_a_miss_with_no_streak_keeps_the_freeze():
    assert rules.streak_after_miss(0, 1) == (0, 1, False)


def test_milestones_pay_at_3_5_and_10_only():
    assert [n for n in range(1, 12) if rules.milestone_bonus(n)] == [3, 5, 10]


def test_every_fourth_check_in_gives_a_freeze_unless_the_person_holds_the_most():
    assert rules.checkin_reward(4, 1) == {"kind": "freeze", "points": 0}
    assert rules.checkin_reward(4, rules.MAX_FREEZES) == {"kind": "points", "points": 25}
    assert rules.checkin_reward(3, 0) == {"kind": "points", "points": 25}


def test_rewards_are_never_random():
    assert [rules.checkin_reward(n, 0) for n in range(1, 9)] == [rules.checkin_reward(n, 0) for n in range(1, 9)]


def test_a_clinic_day_is_finished_when_every_booked_visit_is_closed():
    assert rules.day_is_finished(["COMPLETED", "COMPLETED"])
    assert not rules.day_is_finished(["COMPLETED", "BOOKED"])


def test_a_patient_who_did_not_come_does_not_stop_the_day_but_a_day_of_no_shows_does_not_count():
    assert rules.day_is_finished(["COMPLETED", "NO_SHOW"])
    assert not rules.day_is_finished(["NO_SHOW"])


def test_cancelled_visits_do_not_count_and_an_empty_day_is_not_finished():
    assert rules.day_is_finished(["COMPLETED", "CANCELLED"])
    assert not rules.day_is_finished([])
    assert not rules.day_is_finished(["CANCELLED"])


def test_level_up_is_detected_when_a_threshold_is_crossed():
    assert rules.level_up(140, 150, rules.PATIENT_LEVELS)
    assert not rules.level_up(150, 399, rules.PATIENT_LEVELS)
    assert rules.level_up(399, 400, rules.PATIENT_LEVELS)
    assert not rules.level_up(0, 0, rules.PATIENT_LEVELS)


def test_level_info_gives_progress_to_the_next_level():
    info = rules.level_info(275, rules.PATIENT_LEVELS)
    assert info["level"] == 2 and info["next"] == 400 and info["to_next"] == 125
    assert rules.level_info(9999, rules.PATIENT_LEVELS)["next"] is None
    assert rules.level_info(1000, rules.DOCTOR_LEVELS)["level"] == 2
    assert len(rules.DOCTOR_LEVELS) == len(rules.DOCTOR_LEVEL_NAMES)


def test_badges_follow_the_counts():
    assert rules.patient_badges(checkins=0, best_streak=0, morning_checkins=0) == set()
    assert rules.patient_badges(checkins=5, best_streak=5, morning_checkins=1) == set(rules.PATIENT_BADGES)
    assert rules.doctor_badges(on_time_starts=10, perfect_days=1, best_clinic_streak=7, patients_seen=100) == set(
        rules.DOCTOR_BADGES
    )
    assert rules.doctor_badges(on_time_starts=9, perfect_days=0, best_clinic_streak=6, patients_seen=99) == set()


def test_the_scoring_code_never_looks_at_medical_content():
    root = Path(__file__).resolve().parent.parent / "services" / "gamification"
    text = "\n".join(p.read_text(encoding="utf-8").lower() for p in root.glob("*.py") if p.name != "rules.py")
    for word in ("diagnos", "prescription", "test_order", "extracted_text", "clinical_summary"):
        assert word not in text
    for path in root.glob("*.py"):
        assert "import random" not in path.read_text(encoding="utf-8")
