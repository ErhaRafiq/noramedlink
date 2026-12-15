"""Health tracker rules: categories, warnings (two in a row unless urgent), statistics, BMI and weight."""

from datetime import UTC, date, datetime, timedelta

import pytest

from services import body_measurements as bm
from services import vitals_rules as r

T0 = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)


def bp(*pairs):
    return [r.BpReading(T0 + timedelta(days=i), s, d) for i, (s, d) in enumerate(pairs)]


def sugar(*items):
    return [r.SugarReading(T0 + timedelta(days=i), v, c) for i, (v, c) in enumerate(items)]


# --- blood pressure (ACC/AHA 2017) ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("s", "d", "key"),
    [
        (118, 76, "normal"),
        (119, 79, "normal"),
        (120, 79, "elevated"),
        (129, 79, "elevated"),
        (120, 30, "low"),
        (120, 50, "low"),
        (125, 59, "low"),
        (125, 80, "stage1"),  # a diastolic of 80 is stage 1 even with a normal systolic
        (130, 70, "stage1"),
        (139, 89, "stage1"),
        (140, 70, "stage2"),
        (120, 90, "stage2"),
        (179, 119, "stage2"),
        (180, 90, "crisis"),
        (150, 120, "crisis"),
        (88, 70, "low"),
        (110, 58, "low"),
    ],
)
def test_bp_categories(s, d, key):
    assert r.bp_category(s, d).key == key


def test_crisis_is_urgent_on_a_single_reading():
    found = r.bp_warnings(bp((185, 100)))
    assert [w.level for w in found] == ["urgent"] and "seek medical care now" in found[0].text


def test_one_high_reading_is_not_a_warning():
    assert r.bp_warnings(bp((150, 95))) == []
    assert r.bp_warnings(bp((118, 76), (150, 95))) == []


def test_two_stage2_readings_in_a_row_warn():
    assert [w.code for w in r.bp_warnings(bp((118, 76), (150, 95), (146, 92)))] == ["bp_stage2"]


def test_two_stage1_readings_in_a_row_warn_softer():
    assert [w.code for w in r.bp_warnings(bp((132, 82), (135, 84)))] == ["bp_stage1"]


def test_a_gap_in_a_row_resets_the_warning():
    assert r.bp_warnings(bp((150, 95), (118, 76), (146, 92))) == []


def test_elevated_and_low_never_warn():
    assert r.bp_warnings(bp((125, 75), (127, 76))) == []
    assert r.bp_warnings(bp((85, 55), (86, 56))) == []


# --- blood sugar (ADA) ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "context", "key"),
    [
        (53, "fasting", "urgent_low"),
        (54, "fasting", "low"),
        (69, "random", "low"),
        (70, "fasting", "in_range"),
        (99, "fasting", "in_range"),
        (100, "fasting", "above"),
        (125, "fasting", "above"),
        (126, "fasting", "high"),
        (139, "after_meal", "in_range"),
        (140, "after_meal", "above"),
        (199, "after_meal", "above"),
        (200, "after_meal", "high"),
        (150, "random", "above"),
        (200, "random", "high"),
    ],
)
def test_sugar_categories(value, context, key):
    assert r.sugar_category(value, context).key == key


def test_the_same_number_reads_differently_by_context():
    assert r.sugar_category(110, "fasting").key == "above"
    assert r.sugar_category(110, "after_meal").key == "in_range"


def test_under_54_is_urgent_on_a_single_reading():
    found = r.sugar_warnings(sugar((50, "random")))
    assert [w.level for w in found] == ["urgent"]


def test_two_lows_warn_but_one_does_not():
    assert r.sugar_warnings(sugar((65, "fasting"))) == []
    assert [w.code for w in r.sugar_warnings(sugar((90, "fasting"), (65, "random"), (62, "fasting")))] == ["sugar_low"]


def test_two_highs_in_a_row_warn():
    assert [w.code for w in r.sugar_warnings(sugar((130, "fasting"), (210, "after_meal")))] == ["sugar_high"]
    assert r.sugar_warnings(sugar((130, "fasting"), (110, "fasting"))) == []


# --- BMI (WHO Asian cut-offs) --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "label"),
    [
        (18.4, "Below the healthy range"),
        (18.5, "Healthy range"),
        (22.9, "Healthy range"),
        (23.0, "Above the healthy range"),
        (27.4, "Above the healthy range"),
        (27.5, "Well above the healthy range"),
    ],
)
def test_bmi_bands_use_gentle_words(value, label):
    assert r.bmi_band(value, 30).label == label


def test_the_patient_never_sees_a_medical_label():
    labels = " ".join(b.label for v in (17, 21, 25, 30) if (b := r.bmi_band(v, 30)))
    assert not any(word in labels.lower() for word in ("obese", "obesity", "overweight", "underweight"))


def test_no_band_when_pregnant_a_child_or_age_unknown():
    assert r.bmi_band(25, 30, pregnant=True) is None
    assert r.bmi_band(25, 15) is None
    assert r.bmi_band(25, None) is None
    assert r.bmi_band(None, 30) is None


def test_bmi_warning_needs_two_in_a_row():
    assert r.bmi_warnings([24.0], 30) == []
    assert [w.code for w in r.bmi_warnings([21.0, 24.0, 25.0], 30)] == ["bmi_above"]
    assert [w.code for w in r.bmi_warnings([18.0, 17.5], 30)] == ["bmi_below"]
    assert r.bmi_warnings([24.0, 25.0], 30, pregnant=True) == []


def test_weight_change_over_5_percent_in_30_days_warns():
    history = [bm.Reading(80.0, date(2026, 11, 20)), bm.Reading(75.0, date(2026, 12, 10))]
    found = r.weight_warnings(history)
    assert [w.code for w in found] == ["weight_change"] and "gone down" in found[0].text
    gain = [bm.Reading(60.0, date(2026, 11, 20)), bm.Reading(64.0, date(2026, 12, 10))]
    assert "gone up" in r.weight_warnings(gain)[0].text
    small = [bm.Reading(80.0, date(2026, 11, 20)), bm.Reading(78.0, date(2026, 12, 10))]
    assert r.weight_warnings(small) == []
    slow = [bm.Reading(80.0, date(2026, 9, 1)), bm.Reading(70.0, date(2026, 12, 10))]
    assert r.weight_warnings(slow) == []  # only the 30-day window is a warning here


# --- statistics ----------------------------------------------------------------------------------------------------


def test_bp_stats():
    s = r.bp_stats(bp((118, 76), (150, 95), (122, 78), (130, 82)))
    assert (s.count, s.average, s.highest, s.lowest) == (4, 130.0, 150.0, 118.0)
    assert (s.average_diastolic, s.highest_diastolic, s.lowest_diastolic) == (82.8, 95.0, 76.0)
    assert s.percent_in_range == 25.0  # only 118/76 is normal


def test_sugar_stats_use_each_readings_own_context():
    s = r.sugar_stats(sugar((90, "fasting"), (110, "fasting"), (130, "after_meal"), (210, "random")))
    assert (s.count, s.highest, s.lowest) == (4, 210.0, 90.0)
    assert s.percent_in_range == 50.0  # 90 fasting and 130 after a meal


def test_empty_stats_have_no_numbers():
    s = r.bp_stats([])
    assert (s.count, s.average, s.percent_in_range) == (0, None, None)
    assert r.sugar_stats([]).average is None


def test_weight_stats_share_in_range_needs_a_height_and_an_adult():
    s = r.weight_stats([60.0, 80.0], 170.0, 30, False)  # BMI 20.8 and 27.7
    assert s.percent_in_range == 50.0 and s.average == 70.0
    assert r.weight_stats([60.0], None, 30, False).percent_in_range is None
    assert r.weight_stats([60.0], 170.0, 30, True).percent_in_range is None
