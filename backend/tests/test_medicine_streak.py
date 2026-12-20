from datetime import date, timedelta

from services.medicine_streak import streaks

TODAY = date(2026, 12, 20)


def d(n):
    return TODAY - timedelta(days=n)


def test_no_doses_means_no_streak():
    assert streaks([], TODAY) == {
        "current_streak": 0, "best_streak": 0, "today_taken": 0, "today_total": 0, "milestones_reached": [],
    }  # fmt: skip


def test_days_in_a_row_count():
    doses = [(d(3), "TAKEN"), (d(2), "TAKEN"), (d(1), "TAKEN"), (d(1), "TAKEN")]
    assert streaks(doses, TODAY)["current_streak"] == 3


def test_a_missed_or_skipped_dose_breaks_the_day():
    doses = [(d(3), "TAKEN"), (d(2), "TAKEN"), (d(1), "TAKEN"), (d(1), "SKIPPED")]
    result = streaks(doses, TODAY)
    assert result["current_streak"] == 0 and result["best_streak"] == 2


def test_an_unfinished_today_does_not_break_but_a_finished_today_counts():
    yesterday = [(d(2), "TAKEN"), (d(1), "TAKEN")]
    assert streaks([*yesterday, (TODAY, "UPCOMING")], TODAY)["current_streak"] == 2
    assert streaks([*yesterday, (TODAY, "DUE_NOW")], TODAY)["current_streak"] == 2
    assert streaks([*yesterday, (TODAY, "TAKEN")], TODAY)["current_streak"] == 3
    assert streaks([*yesterday, (TODAY, "MISSED")], TODAY)["current_streak"] == 0


def test_a_day_with_no_doses_is_neutral():
    doses = [(d(3), "TAKEN"), (d(1), "TAKEN")]  # nothing was scheduled two days ago
    assert streaks(doses, TODAY)["current_streak"] == 2


def test_only_taken_counts_and_milestones():
    doses = [(d(i), "TAKEN") for i in range(1, 8)]
    result = streaks(doses, TODAY)
    assert result["current_streak"] == 7 and result["milestones_reached"] == [7]
    assert streaks([(TODAY, "TAKEN"), (TODAY, "UPCOMING")], TODAY)["today_taken"] == 1


def test_best_streak_survives_a_break():
    doses = [(d(9), "TAKEN"), (d(8), "TAKEN"), (d(7), "TAKEN"), (d(6), "MISSED"), (d(1), "TAKEN")]
    result = streaks(doses, TODAY)
    assert result["best_streak"] == 3 and result["current_streak"] == 1
