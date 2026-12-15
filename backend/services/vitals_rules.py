"""Health tracker rules: blood pressure, blood sugar, BMI and weight change. Advisory wording only.

Pure functions, no database and no clock: readings and dates come in as arguments, so the rules are easy to test.
Nothing here leaves the server, and nothing here is a diagnosis: every line is wording for a conversation with a
clinician ("ask your doctor"), never a verdict.

Sources:
- Blood pressure: Whelton PK et al. 2017 ACC/AHA guideline for high blood pressure in adults (categories normal,
  elevated, stage 1, stage 2). The "seek medical care now" line is 180 or more over 120 or more (the guideline's
  "higher than 180 and/or 120" crisis level, taken as "at or above" here, an app rule (demo)).
- Blood sugar: American Diabetes Association, Standards of Care in Diabetes (diagnostic cut-offs for fasting and for
  the 2-hour value; low below 70 mg/dL, "level 2" below 54 mg/dL). The ranges for a random reading are an app rule
  (demo): the ADA gives no normal range for one.
- BMI: WHO Expert Consultation, Lancet 2004;363:157-163 (Asian cut-offs 18.5, 23 and 27.5), shown to the patient in
  gentle words. The weight change flag is the existing 30-day criterion in `body_measurements.py`.
- A warning needs two readings in a row, except the urgent ones (one is enough).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from services import body_measurements as bm

# --- numbers -------------------------------------------------------------------------------------------------------

BP_CRISIS_SYSTOLIC = 180
BP_CRISIS_DIASTOLIC = 120
BP_STAGE2 = (140, 90)
BP_STAGE1 = (130, 80)
BP_ELEVATED_SYSTOLIC = 120
BP_LOW = (90, 60)  # an app rule (demo): below either number is "lower than usual", with no warning

SUGAR_URGENT_BELOW = 54.0
SUGAR_LOW_BELOW = 70.0
SUGAR_CONTEXTS = ("fasting", "after_meal", "random")
SUGAR_CONTEXT_LABELS = {"fasting": "Fasting", "after_meal": "2 hours after a meal", "random": "Random"}
# (upper end of the usual range, from here it is high), in mg/dL
SUGAR_LIMITS = {"fasting": (100.0, 126.0), "after_meal": (140.0, 200.0), "random": (140.0, 200.0)}

BMI_HEALTHY = (18.5, 23.0)  # 18.5 up to but not including 23
BMI_ABOVE_FROM = 23.0
BMI_WELL_ABOVE_FROM = 27.5
WEIGHT_CHANGE_DAYS = 30
ADULT_AGE = 18

PREGNANCY_NOTE = "Pregnancy ranges are different. Ask your doctor what is right for you."
UNDER_18_NOTE = "These ranges are for adults. Ask your doctor what is right for you."
ADVISORY_NOTE = "This is general information, not a diagnosis. Your doctor can tell you what it means for you."
URGENT_BP_TEXT = (
    "This reading is very high. Please seek medical care now (call 1122 or go to the nearest emergency department)."
)
URGENT_SUGAR_TEXT = (
    "This reading is very low. Please seek medical care now (call 1122 or go to the nearest emergency department)."
)

TONES = ("ok", "watch", "high", "urgent", "info")


@dataclass(frozen=True)
class Category:
    key: str
    label: str
    tone: str  # one of TONES: the page colours it, the words carry the meaning


@dataclass(frozen=True)
class Warning:
    code: str
    level: str  # "urgent" (one reading is enough) or "advice" (two readings in a row)
    title: str
    text: str


@dataclass(frozen=True)
class BpReading:
    at: datetime
    systolic: int
    diastolic: int


@dataclass(frozen=True)
class SugarReading:
    at: datetime
    value: float
    context: str


@dataclass(frozen=True)
class Stats:
    count: int
    average: float | None
    highest: float | None
    lowest: float | None
    percent_in_range: float | None  # 0-100, one decimal; None without readings or without a range that applies
    average_diastolic: float | None = None  # blood pressure only
    highest_diastolic: float | None = None
    lowest_diastolic: float | None = None


# --- blood pressure ------------------------------------------------------------------------------------------------

BP_ORDER = {"low": -1, "normal": 0, "elevated": 1, "stage1": 2, "stage2": 3, "crisis": 4}
_BP = {
    "low": Category("low", "Lower than usual", "watch"),
    "normal": Category("normal", "Normal", "ok"),
    "elevated": Category("elevated", "Slightly raised", "watch"),
    "stage1": Category("stage1", "High (stage 1)", "high"),
    "stage2": Category("stage2", "High (stage 2)", "high"),
    "crisis": Category("crisis", "Very high: seek medical care now", "urgent"),
}


def bp_category(systolic: int, diastolic: int) -> Category:
    if systolic >= BP_CRISIS_SYSTOLIC or diastolic >= BP_CRISIS_DIASTOLIC:
        return _BP["crisis"]
    if systolic >= BP_STAGE2[0] or diastolic >= BP_STAGE2[1]:
        return _BP["stage2"]
    if systolic >= BP_STAGE1[0] or diastolic >= BP_STAGE1[1]:
        return _BP["stage1"]
    if systolic < BP_LOW[0] or diastolic < BP_LOW[1]:
        return _BP["low"]
    if systolic >= BP_ELEVATED_SYSTOLIC:
        return _BP["elevated"]
    return _BP["normal"]


def bp_warnings(readings: list[BpReading]) -> list[Warning]:
    """`readings` oldest first. One crisis reading is urgent; two in a row at stage 1 or higher is advice."""
    if not readings:
        return []
    last = readings[-1]
    if bp_category(last.systolic, last.diastolic).key == "crisis":
        return [Warning("bp_crisis", "urgent", "Very high blood pressure", URGENT_BP_TEXT)]
    if len(readings) < 2:
        return []
    keys = [bp_category(r.systolic, r.diastolic).key for r in readings[-2:]]
    if all(BP_ORDER[k] >= BP_ORDER["stage2"] for k in keys):
        return [
            Warning(
                "bp_stage2",
                "advice",
                "Your last two readings were high",
                "Your last two blood pressure readings were in the high (stage 2) range. Please talk to your doctor soon.",
            )
        ]
    if all(BP_ORDER[k] >= BP_ORDER["stage1"] for k in keys):
        return [
            Warning(
                "bp_stage1",
                "advice",
                "Your last two readings were above normal",
                "Your last two blood pressure readings were above the normal range. Mention it to your doctor.",
            )
        ]
    return []


# --- blood sugar ---------------------------------------------------------------------------------------------------

SUGAR_ORDER = {"urgent_low": -2, "low": -1, "in_range": 0, "above": 1, "high": 2}
_SUGAR = {
    "urgent_low": Category("urgent_low", "Very low: seek medical care now", "urgent"),
    "low": Category("low", "Low", "high"),
    "in_range": Category("in_range", "In the usual range", "ok"),
    "above": Category("above", "Above the usual range", "watch"),
    "high": Category("high", "High", "high"),
}


def sugar_category(value: float, context: str) -> Category:
    if value < SUGAR_URGENT_BELOW:
        return _SUGAR["urgent_low"]
    if value < SUGAR_LOW_BELOW:
        return _SUGAR["low"]
    upper, high_from = SUGAR_LIMITS.get(context, SUGAR_LIMITS["random"])
    if value >= high_from:
        return _SUGAR["high"]
    if value >= upper:
        return _SUGAR["above"]
    return _SUGAR["in_range"]


def sugar_warnings(readings: list[SugarReading]) -> list[Warning]:
    """`readings` oldest first. A reading under 54 is urgent on its own; two lows or two highs in a row are advice."""
    if not readings:
        return []
    last = readings[-1]
    last_key = sugar_category(last.value, last.context).key
    if last_key == "urgent_low":
        return [Warning("sugar_urgent_low", "urgent", "Very low blood sugar", URGENT_SUGAR_TEXT)]
    if len(readings) < 2:
        return []
    keys = [sugar_category(r.value, r.context).key for r in readings[-2:]]
    if all(k in ("low", "urgent_low") for k in keys):
        return [
            Warning(
                "sugar_low",
                "advice",
                "Your last two readings were low",
                "Your last two blood sugar readings were below 70 mg/dL. Please talk to your doctor.",
            )
        ]
    if all(k == "high" for k in keys):
        return [
            Warning(
                "sugar_high",
                "advice",
                "Your last two readings were high",
                "Your last two blood sugar readings were high. Please talk to your doctor soon.",
            )
        ]
    return []


# --- BMI and weight ------------------------------------------------------------------------------------------------

_BMI = {
    "below": Category("below", "Below the healthy range", "watch"),
    "healthy": Category("healthy", "Healthy range", "ok"),
    "above": Category("above", "Above the healthy range", "watch"),
    "well_above": Category("well_above", "Well above the healthy range", "high"),
}


def bmi_band(value: float | None, age: int | None, pregnant: bool = False) -> Category | None:
    """The patient's gentle band from the WHO Asian cut-offs. None when it does not apply: no BMI, pregnant, or an
    age that is unknown or under 18 (the same conditions as the doctor's category in `body_measurements.py`)."""
    if value is None or pregnant or age is None or age < ADULT_AGE:
        return None
    if value < BMI_HEALTHY[0]:
        return _BMI["below"]
    if value < BMI_ABOVE_FROM:
        return _BMI["healthy"]
    if value < BMI_WELL_ABOVE_FROM:
        return _BMI["above"]
    return _BMI["well_above"]


def bmi_warnings(bmis: list[float], age: int | None, pregnant: bool = False) -> list[Warning]:
    """`bmis` is the BMI at each of the last weights, oldest first (the latest height): two in a row outside the
    healthy range."""
    if pregnant or len(bmis) < 2:
        return []
    keys = [b.key if (b := bmi_band(v, age)) else None for v in bmis[-2:]]
    if all(k in ("above", "well_above") for k in keys):
        return [
            Warning(
                "bmi_above",
                "advice",
                "Your BMI is above the healthy range",
                "Your last two weights give a BMI above the healthy range for Asian adults (23 or more). "
                "Ask your doctor what that means for you.",
            )
        ]
    if all(k == "below" for k in keys):
        return [
            Warning(
                "bmi_below",
                "advice",
                "Your BMI is below the healthy range",
                "Your last two weights give a BMI below the healthy range (under 18.5). "
                "Ask your doctor what that means for you.",
            )
        ]
    return []


def weight_warnings(history: list[bm.Reading]) -> list[Warning]:
    """The existing 30-day weight change criterion (5 % or more), worded for the patient."""
    for flag in bm.weight_change_flags(history):
        if flag.window_days == WEIGHT_CHANGE_DAYS:
            direction = "gone down" if flag.percent < 0 else "gone up"
            return [
                Warning(
                    "weight_change",
                    "advice",
                    "Your weight changed a lot this month",
                    f"Your weight has {direction} by {abs(flag.percent):g} % in the last {WEIGHT_CHANGE_DAYS} days. "
                    "Please mention it to your doctor.",
                )
            ]
    return []


# --- statistics ----------------------------------------------------------------------------------------------------


def _round(value: float) -> float:
    return round(value, 1)


def _share(flags: list[bool]) -> float | None:
    return _round(100 * sum(flags) / len(flags)) if flags else None


def bp_stats(readings: list[BpReading]) -> Stats:
    if not readings:
        return Stats(0, None, None, None, None)
    sys_values = [r.systolic for r in readings]
    dia_values = [r.diastolic for r in readings]
    return Stats(
        count=len(readings),
        average=_round(sum(sys_values) / len(sys_values)),
        highest=float(max(sys_values)),
        lowest=float(min(sys_values)),
        percent_in_range=_share([bp_category(r.systolic, r.diastolic).key == "normal" for r in readings]),
        average_diastolic=_round(sum(dia_values) / len(dia_values)),
        highest_diastolic=float(max(dia_values)),
        lowest_diastolic=float(min(dia_values)),
    )


def sugar_stats(readings: list[SugarReading]) -> Stats:
    if not readings:
        return Stats(0, None, None, None, None)
    values = [r.value for r in readings]
    return Stats(
        count=len(readings),
        average=_round(sum(values) / len(values)),
        highest=max(values),
        lowest=min(values),
        percent_in_range=_share([sugar_category(r.value, r.context).key == "in_range" for r in readings]),
    )


def weight_stats(values: list[float], height_cm: float | None, age: int | None, pregnant: bool) -> Stats:
    """Weight in kg. The share in range is the share of weights whose BMI is in the healthy range, and exists only
    where a BMI band applies (a height, an adult age, not pregnant)."""
    if not values:
        return Stats(0, None, None, None, None)
    in_range: list[bool] = []
    if height_cm:
        for weight in values:
            band = bmi_band(bm.bmi(weight, height_cm), age, pregnant)
            if band is not None:
                in_range.append(band.key == "healthy")
    return Stats(
        count=len(values),
        average=_round(sum(values) / len(values)),
        highest=max(values),
        lowest=min(values),
        percent_in_range=_share(in_range) if len(in_range) == len(values) else None,
    )
