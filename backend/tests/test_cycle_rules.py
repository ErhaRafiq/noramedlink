"""Cycle rules: predictions, averages, regularity, warnings and reminders (pure functions, no database)."""

from datetime import date, timedelta

import pytest

from services import cycle_rules as r

D0 = date(2026, 1, 1)


def starts(*lengths: int, first: date = D0) -> list[r.PeriodSpan]:
    """Periods whose starts are `lengths` days apart, each lasting 5 days (the last one is ended too)."""
    out, day = [], first
    out.append(r.PeriodSpan(day, day + timedelta(days=4)))
    for n in lengths:
        day = day + timedelta(days=n)
        out.append(r.PeriodSpan(day, day + timedelta(days=4)))
    return out


def codes(found: list[r.Warning]) -> set[str]:
    return {w.code for w in found}


# --- cycles and the weighted average -----------------------------------------------------------------------------


def test_cycles_ignore_missed_logs():
    periods = starts(28, 10, 29, 120, 27)  # 10 and 120 days are not real cycles
    assert [c.length for c in r.cycles_from(periods)] == [28, 10, 29, 120, 27]
    assert [c.length for c in r.valid_cycles(periods)] == [28, 29, 27]


@pytest.mark.parametrize("length,kept", [(14, False), (15, True), (90, True), (91, False)])
def test_cycle_length_limits(length, kept):
    assert bool(r.valid_cycles(starts(length))) is kept


def test_weighted_average_favours_recent_and_uses_six():
    assert r.weighted_average([]) is None
    assert r.weighted_average([28]) == 28
    assert r.weighted_average([30, 26]) == pytest.approx((30 + 52) / 3)
    # Only the last 6 count: the 99 is dropped.
    assert r.weighted_average([99, 28, 28, 28, 28, 28, 28]) == 28


def test_prediction_from_history():
    periods = starts(28, 28, 28, 28, 28)
    p = r.predict(periods, usual_cycle_length=35)
    assert p is not None
    assert p.cycle_length == 28 and p.based_on_cycles == 5
    assert p.next_period == periods[-1].start + timedelta(days=28)
    assert p.ovulation == p.next_period - timedelta(days=14)
    assert p.fertile_start == p.ovulation - timedelta(days=5)
    assert p.fertile_end == p.ovulation + timedelta(days=1)
    assert p.confidence == "high"
    assert p.range_start < p.next_period < p.range_end


def test_prediction_falls_back_to_usual_length_with_low_confidence():
    p = r.predict([r.PeriodSpan(D0)], usual_cycle_length=30)
    assert p is not None and p.cycle_length == 30 and p.based_on_cycles == 0 and p.confidence == "low"
    assert r.predict([r.PeriodSpan(D0)], usual_cycle_length=None) is None
    assert r.predict([], usual_cycle_length=28) is None


def test_confidence_bands():
    assert r.confidence_for([28, 28]) == "low"
    assert r.confidence_for([28, 28, 28]) == "medium"
    assert r.confidence_for([28, 28, 28, 28, 28]) == "high"
    assert r.confidence_for([20, 30, 28, 28, 28]) == "low"  # spread of 10
    assert r.confidence_for([25, 32, 28, 28, 28]) == "high"  # spread of 7


def test_future_predictions_count_on():
    periods = starts(28, 28, 28)
    first, second, third = r.future_predictions(periods, 28, count=3)
    assert second.next_period == first.next_period + timedelta(days=28)
    assert third.next_period == second.next_period + timedelta(days=28)


# --- today ---------------------------------------------------------------------------------------------------------


def test_today_without_data():
    assert r.today_status([], None, None, D0).kind == "unknown"


def test_today_period_in_n_days():
    periods = starts(28, 28, 28)
    next_period = r.predict(periods, 28).next_period
    status = r.today_status(periods, 28, 5, next_period - timedelta(days=5))
    assert status.headline == "Period in 5 days" and status.days == 5
    assert r.today_status(periods, 28, 5, next_period - timedelta(days=1)).headline == "Period in 1 day"


def test_today_period_day_n():
    periods = [r.PeriodSpan(D0)]
    status = r.today_status(periods, 28, 5, D0 + timedelta(days=2))
    assert status.headline == "Period · day 3" and status.phase == "menstrual" and status.cycle_day == 3


def test_today_period_ended_is_not_period_day():
    periods = [r.PeriodSpan(D0, D0 + timedelta(days=3))]
    assert r.today_status(periods, 28, 5, D0 + timedelta(days=4)).kind == "period_in"


def test_today_late_and_expected_today():
    periods = [r.PeriodSpan(D0, D0 + timedelta(days=4))]
    due = D0 + timedelta(days=28)
    assert r.today_status(periods, 28, 5, due).headline == "Period expected today"
    assert r.today_status(periods, 28, 5, due + timedelta(days=1)).headline == "Period 1 day late"
    late = r.today_status(periods, 28, 5, due + timedelta(days=4))
    assert late.headline == "Period 4 days late" and late.phase == "late" and late.days == 4


def test_today_phases():
    periods = [r.PeriodSpan(D0, D0 + timedelta(days=4))]
    p = r.predict(periods, 28)
    assert r.today_status(periods, 28, 5, D0 + timedelta(days=6)).phase == "follicular"
    assert r.today_status(periods, 28, 5, p.fertile_start).phase == "fertile"
    assert r.today_status(periods, 28, 5, p.ovulation).phase == "ovulation"
    assert r.today_status(periods, 28, 5, p.fertile_end + timedelta(days=1)).phase == "luteal"


def test_stale_ongoing_period_is_not_a_current_period_after_15_days():
    periods = [r.PeriodSpan(D0)]  # never ended
    assert r.today_status(periods, 28, 5, D0 + timedelta(days=14)).kind == "period_day"
    assert r.today_status(periods, 28, 5, D0 + timedelta(days=15)).kind != "period_day"


# --- averages and regularity ---------------------------------------------------------------------------------------


def test_averages():
    periods = starts(28, 30, 26)
    stats = r.averages(periods, periods[-1].start + timedelta(days=1), age=30)
    assert stats.cycles_counted == 3
    assert stats.cycle_length == 28.0 and stats.period_length == 5.0
    assert (stats.shortest_cycle, stats.longest_cycle, stats.variation_days) == (26, 30, 4)
    assert stats.regularity == "regular"


def test_regularity_needs_three_cycles_in_last_twelve_months():
    periods = starts(28, 28)
    assert r.averages(periods, periods[-1].start, 30).regularity is None
    old = starts(28, 28, 28, first=date(2024, 1, 1))
    assert r.averages(old, date(2026, 6, 1), 30).cycles_counted == 0


@pytest.mark.parametrize(
    "age,variation,expected",
    [
        (30, 7, "regular"),
        (30, 8, "irregular"),
        (26, 8, "irregular"),
        (41, 7, "regular"),
        (25, 8, "regular"),  # outside 26-41 the limit is 9
        (25, 10, "irregular"),
        (42, 9, "regular"),
        (None, 9, "regular"),
        (None, 10, "irregular"),
    ],
)
def test_regularity_age_thresholds(age, variation, expected):
    periods = starts(28, 28 + variation, 28)
    assert r.averages(periods, periods[-1].start, age).regularity == expected


# --- warnings -----------------------------------------------------------------------------------------------------


def test_no_warnings_for_a_steady_cycle():
    periods = starts(28, 28, 28, 28)
    assert r.warnings(periods, {}, periods[-1].start + timedelta(days=3), 30, 28) == []


def test_frequent_needs_two_of_last_three():
    assert "frequent" in codes(r.warnings(starts(28, 22, 23), {}, D0 + timedelta(days=75), 30, 28))
    assert "frequent" not in codes(r.warnings(starts(22, 28, 28), {}, D0 + timedelta(days=80), 30, 28))
    assert "frequent" not in codes(r.warnings(starts(23, 24, 28), {}, D0 + timedelta(days=80), 30, 28))  # 24 is normal


def test_infrequent_needs_two_of_last_three():
    assert "infrequent" in codes(r.warnings(starts(28, 40, 39), {}, D0 + timedelta(days=110), 30, 28))
    assert "infrequent" not in codes(r.warnings(starts(28, 38, 38), {}, D0 + timedelta(days=110), 30, 28))


def test_missed_logs_do_not_trigger_frequent():
    periods = starts(28, 10, 12)  # 10 and 12 are missed logs, ignored
    assert "frequent" not in codes(r.warnings(periods, {}, periods[-1].start, 30, 28))


def test_irregular():
    periods = starts(24, 33, 25)
    assert "irregular" in codes(r.warnings(periods, {}, periods[-1].start + timedelta(days=2), 30, 28))


def test_prolonged_period():
    long = [r.PeriodSpan(D0, D0 + timedelta(days=8)), r.PeriodSpan(D0 + timedelta(days=28), D0 + timedelta(days=33))]
    assert "prolonged" in codes(r.warnings(long, {}, D0 + timedelta(days=40), 30, 28))  # 9 days
    ok = [r.PeriodSpan(D0, D0 + timedelta(days=7))]  # exactly 8 days
    assert "prolonged" not in codes(r.warnings(ok, {}, D0 + timedelta(days=10), 30, 28))


def test_heavy_flow_three_days():
    periods = starts(28)
    start = periods[-1].start
    assert "heavy" in codes(r.warnings(periods, {start: 3}, start + timedelta(days=5), 30, 28))
    assert "heavy" not in codes(r.warnings(periods, {start: 2}, start + timedelta(days=5), 30, 28))


def test_no_period_90_days_and_late_7_days():
    periods = [r.PeriodSpan(D0, D0 + timedelta(days=4))]
    assert "no_period_90" in codes(r.warnings(periods, {}, D0 + timedelta(days=90), 30, 28))
    assert "no_period_90" not in codes(r.warnings(periods, {}, D0 + timedelta(days=89), 30, 28))
    # Late 7 days: due on day 28, so day 35.
    assert "late_7" in codes(r.warnings(periods, {}, D0 + timedelta(days=35), 30, 28))
    assert "late_7" not in codes(r.warnings(periods, {}, D0 + timedelta(days=34), 30, 28))
    # Past 90 days only the stronger warning shows.
    both = codes(r.warnings(periods, {}, D0 + timedelta(days=100), 30, 28))
    assert "no_period_90" in both and "late_7" not in both


def test_warning_text_is_advisory_and_never_a_diagnosis():
    banned = ("you have ", "diagnos", "pcos", "disease", "cancer", "definitely")
    for code, text in r.WARNING_TEXT.items():
        assert "doctor" in text.lower() or "pregnancy test" in text.lower(), code
        assert not any(word in text.lower() for word in banned), code


# --- reminders -----------------------------------------------------------------------------------------------------


def test_reminder_days():
    periods = [r.PeriodSpan(D0, D0 + timedelta(days=4))]
    p = r.predict(periods, 28)
    due = p.next_period
    assert r.reminder_kind(p, due - timedelta(days=2), False) == "before_2"
    assert r.reminder_kind(p, due + timedelta(days=1), False) == "late_1"
    assert r.reminder_kind(p, due + timedelta(days=3), False) == "late_3"
    for offset in (-3, -1, 0, 2, 4):
        assert r.reminder_kind(p, due + timedelta(days=offset), False) is None
    assert r.reminder_kind(p, due - timedelta(days=2), True) is None  # already in a period
    assert r.reminder_kind(None, due, False) is None


# --- calendar ------------------------------------------------------------------------------------------------------


def test_calendar_marks():
    periods = [r.PeriodSpan(D0, D0 + timedelta(days=4))]
    p = r.predict(periods, 28)
    marks = r.calendar_marks(periods, 28, 5, D0, D0 + timedelta(days=60), D0 + timedelta(days=10))
    assert marks[D0].period and marks[D0 + timedelta(days=4)].period
    assert marks[p.next_period].predicted_period and not marks[p.next_period].period
    assert marks[p.ovulation].ovulation and marks[p.ovulation].fertile
    assert marks[p.fertile_start].fertile and marks[p.fertile_end].fertile
    assert (p.fertile_end + timedelta(days=1)) not in marks or not marks[p.fertile_end + timedelta(days=1)].fertile
