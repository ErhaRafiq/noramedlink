"""Menstrual cycle rules: predictions, averages, regularity and advisory warnings.

Pure functions, no database and no clock: every date comes in as an argument (the caller passes the local date from
`services/clock.py`, Asia/Karachi), so the rules are easy to test. Nothing here leaves the server.

Predictions are an estimate from her own history, not a medical result. The warning thresholds follow FIGO 2018
(abnormal uterine bleeding: frequency, regularity, duration, volume) and every warning is wording for a conversation
with a clinician, never a diagnosis. The prediction range, the confidence bands and the 6-cycle recency weights are
app rules (demo), not clinical standards.
"""

from __future__ import annotations

import itertools
import statistics
from dataclasses import dataclass
from datetime import date, timedelta

# Cycle length (first day of one period to the first day of the next) that counts as a real cycle. Anything outside
# is almost certainly a period that was not logged, and is ignored in every average and prediction.
MIN_CYCLE_DAYS = 15
MAX_CYCLE_DAYS = 90
MAX_PERIOD_DAYS = 15
MIN_USUAL_PERIOD_DAYS = 1
RECENT_CYCLES = 6  # the weighted average uses at most this many of the latest valid cycles
OUTLIER_DAYS = 7  # a cycle this many days or more from the median is treated as a missed log (needs 3+ cycles)
HIGH_VARIATION_SD = 4.0  # above this standard deviation the prediction uses the median, not the weighted mean
LATE_ASK_DAYS = 7  # this late: ask whether she missed it, forgot to log, or might be pregnant
LUTEAL_DAYS = 14  # estimated ovulation = next period - 14 days
FERTILE_BEFORE = 5  # fertile window: ovulation - 5 ... ovulation + 1
FERTILE_AFTER = 1
REGULARITY_MONTHS_DAYS = 365  # regularity and averages look at the last 12 months
REGULARITY_MIN_CYCLES = 3

# FIGO 2018 normal limits for the 3 warnings about frequency and the regularity spread.
FREQUENT_UNDER_DAYS = 24
INFREQUENT_OVER_DAYS = 38
VARIATION_LIMIT_PRIME_AGE = 7  # age 26-41
VARIATION_LIMIT_OTHER = 9  # any other age, or age not known
PROLONGED_OVER_DAYS = 8
HEAVY_FLOW_DAYS = 3
NO_PERIOD_DAYS = 90
LATE_TEST_DAYS = 7

FLOWS = ("spotting", "light", "medium", "heavy")
SYMPTOMS = (
    "cramps",
    "headache",
    "bloating",
    "breast_tenderness",
    "back_pain",
    "acne",
    "nausea",
    "fatigue",
    "cravings",
    "insomnia",
    "diarrhea",
    "constipation",
)
MOODS = ("happy", "calm", "energetic", "sensitive", "anxious", "irritable", "sad", "mood_swings")
GAP_FLAGS = ("missed", "forgot", "illness", "stress")  # why the gap before a period is not a real cycle
LATE_CHOICES = ("missed", "forgot", "pregnant_possible")
GOALS = ("track", "conceive", "health")
DISCHARGE = ("dry", "sticky", "creamy", "watery", "egg_white")
SLEEP = ("poor", "okay", "good")
ENERGY = ("low", "okay", "high")
LH_TEST = ("negative", "positive")
MIN_TEMPERATURE_C = 34.0
MAX_TEMPERATURE_C = 42.0
MAX_NOTE_LENGTH = 500

WARNING_TEXT = {
    "frequent": "Your periods have been coming less than 24 days apart in at least 2 of your last 3 cycles. "
    "This is worth mentioning to a doctor.",
    "infrequent": "Your periods have been coming more than 38 days apart in at least 2 of your last 3 cycles. "
    "This is worth mentioning to a doctor.",
    "irregular": "The length of your cycles varies more than is usual. This is worth mentioning to a doctor.",
    "prolonged": "A recent period lasted more than 8 days. This is worth mentioning to a doctor.",
    "heavy": "You logged heavy flow on 3 or more days of a recent period. This is worth mentioning to a doctor.",
    "no_period_90": "It has been 90 days or more since your last logged period. Please see a doctor, and consider "
    "a pregnancy test.",
    "late_7": "Your period is 7 or more days late. Consider a pregnancy test, and see a doctor if you are worried.",
}
ADVISORY_NOTE = "Advisory only, based on what you logged. It is not a diagnosis. Talk to a doctor about any concern."


@dataclass(frozen=True)
class PeriodSpan:
    """A logged period. `end` is None while it is ongoing (or was never ended)."""

    start: date
    end: date | None = None
    # The gap before this period was not a real cycle (missed, forgot, illness, stress): never used in an average.
    flag: str | None = None


@dataclass(frozen=True)
class Cycle:
    start: date  # first day of the period that began this cycle
    length: int  # days until the first day of the next period
    flag: str | None = None  # set when the period that ended this cycle was flagged


@dataclass(frozen=True)
class Prediction:
    next_period: date
    range_start: date
    range_end: date
    ovulation: date
    fertile_start: date
    fertile_end: date
    cycle_length: int  # the length the prediction used
    confidence: str  # low, medium or high
    based_on_cycles: int  # valid recent cycles behind it (0 = only her usual length)
    confidence_reason: str = ""  # one plain sentence saying why, e.g. "Low: only 1 cycle logged"


@dataclass(frozen=True)
class Averages:
    cycles_counted: int
    cycle_length: float | None
    period_length: float | None
    shortest_cycle: int | None
    longest_cycle: int | None
    variation_days: int | None
    regularity: str | None  # regular, irregular, or None (needs 3 or more cycles in the last 12 months)


@dataclass(frozen=True)
class TodayStatus:
    kind: str  # unknown, period_in, period_today, period_day, period_late
    headline: str
    cycle_day: int | None
    phase: str | None  # menstrual, follicular, fertile, ovulation, luteal, late
    days: int | None  # days until the period, or days late, or the day of the period
    late_needs_answer: bool = False  # 7 or more days late: ask missed / forgot to log / possibly pregnant


@dataclass(frozen=True)
class Warning:
    code: str
    text: str


def add_days(day: date, days: int) -> date:
    return day + timedelta(days=days)


def period_length(period: PeriodSpan) -> int | None:
    """Days from the first to the last day, both counted. None while ongoing."""
    return None if period.end is None else (period.end - period.start).days + 1


def sorted_periods(periods: list[PeriodSpan]) -> list[PeriodSpan]:
    return sorted(periods, key=lambda p: p.start)


def merge_periods(periods: list[PeriodSpan]) -> list[PeriodSpan]:
    """One entry per real period. Entries that start less than 15 days after the previous one (a duplicate, an
    overlap, or one period logged in two pieces) are the same period: keep the earliest start and the latest end."""
    merged: list[PeriodSpan] = []
    for period in sorted_periods(periods):
        if merged and (period.start - merged[-1].start).days < MIN_CYCLE_DAYS:
            previous = merged[-1]
            ends = [e for e in (previous.end, period.end) if e is not None]
            merged[-1] = PeriodSpan(previous.start, max(ends) if ends else None, previous.flag)
            continue
        merged.append(period)
    return merged


def cycles_from(periods: list[PeriodSpan]) -> list[Cycle]:
    """Every gap between two period starts, oldest first, including gaps that are not valid cycles."""
    ordered = merge_periods(periods)
    return [Cycle(a.start, (b.start - a.start).days, b.flag) for a, b in itertools.pairwise(ordered)]


def valid_cycles(periods: list[PeriodSpan]) -> list[Cycle]:
    """Cycles of 15 to 90 days. Shorter or longer gaps are missed logs and are ignored, and so is a gap she flagged
    (missed, forgot to log, illness, stress)."""
    return [c for c in cycles_from(periods) if MIN_CYCLE_DAYS <= c.length <= MAX_CYCLE_DAYS and c.flag is None]


def weighted_average(lengths: list[int]) -> float | None:
    """Weighted average where the newest cycle weighs most (weights 1, 2, ... n, oldest first). Last 6 only."""
    recent = lengths[-RECENT_CYCLES:]
    if not recent:
        return None
    weights = range(1, len(recent) + 1)
    return sum(w * x for w, x in zip(weights, recent, strict=True)) / sum(weights)


def clean_lengths(periods: list[PeriodSpan]) -> list[int]:
    """The cycle lengths a prediction may use: merged entries, 15 to 90 days, and with 3 or more cycles no length
    7 or more days from the median (a missed period or a forgotten log shows up as a gap of about twice the usual
    one, and must never enter the average). Oldest first."""
    lengths = [c.length for c in valid_cycles(periods)]
    if len(lengths) >= 3:
        median = statistics.median(lengths)
        kept = [n for n in lengths if abs(n - median) < OUTLIER_DAYS]
        if kept:
            return kept
    return lengths


def spread_sd(lengths: list[int]) -> float:
    return statistics.stdev(lengths) if len(lengths) >= 2 else 0.0


def confidence_for(lengths: list[int]) -> tuple[str, str]:
    """(level, reason). High: 3 or more cycles and a standard deviation of 2 days or less. Medium: 2 or more cycles
    and 5 days or less. Otherwise low. App rules (demo), not clinical standards."""
    recent = lengths[-RECENT_CYCLES:]
    n = len(recent)
    if n == 0:
        return "low", "Low: no full cycle logged yet, using your usual length"
    sd = spread_sd(recent)
    if n >= 3 and sd <= 2:
        return "high", f"High: {n} cycles with a steady length (varies by about {sd:.0f} days)"
    if n >= 2 and sd <= 5:
        return "medium", f"Medium: {n} cycles, length varies by about {sd:.0f} days"
    if n < 2:
        return "low", "Low: only 1 cycle logged"
    return "low", f"Low: your cycle length varies a lot (about {sd:.0f} days)"


def predict(periods: list[PeriodSpan], usual_cycle_length: int | None) -> Prediction | None:
    """The next period, its likely range, ovulation and the fertile window. None without a period to count from."""
    ordered = merge_periods(periods)
    if not ordered:
        return None
    lengths = clean_lengths(ordered)
    recent = lengths[-RECENT_CYCLES:]
    sd = spread_sd(recent)
    if not recent:
        if not usual_cycle_length:
            return None
        length = int(usual_cycle_length)
    elif sd > HIGH_VARIATION_SD:
        length = round(statistics.median(recent))  # a wide spread: the middle value, not the mean
    else:
        length = round(weighted_average(lengths) or recent[-1])
    half_width = min(7, max(2, round(1.5 * sd))) if len(recent) >= 3 else 3
    next_period = add_days(ordered[-1].start, length)
    ovulation = add_days(next_period, -LUTEAL_DAYS)
    confidence, reason = confidence_for(lengths)
    return Prediction(
        next_period=next_period,
        range_start=add_days(next_period, -half_width),
        range_end=add_days(next_period, half_width),
        ovulation=ovulation,
        fertile_start=add_days(ovulation, -FERTILE_BEFORE),
        fertile_end=add_days(ovulation, FERTILE_AFTER),
        cycle_length=length,
        confidence=confidence,
        based_on_cycles=len(recent),
        confidence_reason=reason,
    )


def future_predictions(periods: list[PeriodSpan], usual_cycle_length: int | None, count: int = 3) -> list[Prediction]:
    """The next period and the ones after it, each counted on from the one before (for the calendar)."""
    first = predict(periods, usual_cycle_length)
    if first is None:
        return []
    out = [first]
    for _ in range(count - 1):
        previous = out[-1]
        next_period = add_days(previous.next_period, previous.cycle_length)
        ovulation = add_days(next_period, -LUTEAL_DAYS)
        width = (previous.range_end - previous.next_period).days
        out.append(
            Prediction(
                next_period=next_period,
                range_start=add_days(next_period, -width),
                range_end=add_days(next_period, width),
                ovulation=ovulation,
                fertile_start=add_days(ovulation, -FERTILE_BEFORE),
                fertile_end=add_days(ovulation, FERTILE_AFTER),
                cycle_length=previous.cycle_length,
                confidence="low" if previous.confidence == "low" else "medium",
                based_on_cycles=previous.based_on_cycles,
                confidence_reason=previous.confidence_reason,
            )
        )
    return out


def effective_end(period: PeriodSpan, today: date, usual_period_length: int | None) -> date | None:
    """The last day of a period as the calendar shows it: its end, or for an ongoing one the usual length (never
    past today for the 'in progress' test, never more than 15 days)."""
    if period.end is not None:
        return period.end
    usual = max(MIN_USUAL_PERIOD_DAYS, min(usual_period_length or 5, MAX_PERIOD_DAYS))
    return add_days(period.start, usual - 1)


def ongoing_day(periods: list[PeriodSpan], today: date) -> tuple[PeriodSpan, int] | None:
    """The period she is in today: not ended (or ended today or later) and within 15 days of its start."""
    for period in sorted_periods(periods)[::-1]:
        if period.start > today:
            continue
        day = (today - period.start).days + 1
        if period.end is None:
            if day <= MAX_PERIOD_DAYS:
                return period, day
        elif today <= period.end:
            return period, day
        return None  # only the latest period can be the current one
    return None


def phase_for(today: date, last_start: date, period_days: int | None, prediction: Prediction | None) -> str | None:
    day = (today - last_start).days + 1
    if period_days is not None and day <= period_days:
        return "menstrual"
    if prediction is None:
        return None
    if today >= prediction.next_period:
        return "late"
    if today == prediction.ovulation:
        return "ovulation"
    if prediction.fertile_start <= today <= prediction.fertile_end:
        return "fertile"
    if today < prediction.fertile_start:
        return "follicular"
    return "luteal"


def today_status(
    periods: list[PeriodSpan], usual_cycle_length: int | None, usual_period_length: int | None, today: date
) -> TodayStatus:
    ordered = [p for p in sorted_periods(periods) if p.start <= today]
    if not ordered:
        return TodayStatus("unknown", "Log your last period to see predictions", None, None, None)
    prediction = predict(ordered, usual_cycle_length)
    current = ongoing_day(ordered, today)
    last = ordered[-1]
    cycle_day = (today - last.start).days + 1
    if current is not None:
        _, day = current
        return TodayStatus("period_day", f"Period · day {day}", cycle_day, "menstrual", day)
    if prediction is None:
        return TodayStatus("unknown", "Log your usual cycle length to see predictions", cycle_day, None, None)
    ended = period_length(last)
    phase = phase_for(today, last.start, ended, prediction)
    delta = (prediction.next_period - today).days
    if delta > 0:
        word = "day" if delta == 1 else "days"
        return TodayStatus("period_in", f"Period in {delta} {word}", cycle_day, phase, delta)
    if delta == 0:
        return TodayStatus("period_today", "Period expected today", cycle_day, phase, 0)
    late = -delta
    word = "day" if late == 1 else "days"
    return TodayStatus("period_late", f"Period {late} {word} late", cycle_day, "late", late, late >= LATE_ASK_DAYS)


def _within_last_year(cycle: Cycle, today: date) -> bool:
    return (today - cycle.start).days <= REGULARITY_MONTHS_DAYS


def variation_limit(age: int | None) -> int:
    return VARIATION_LIMIT_PRIME_AGE if age is not None and 26 <= age <= 41 else VARIATION_LIMIT_OTHER


def averages(periods: list[PeriodSpan], today: date, age: int | None) -> Averages:
    """Averages over the valid cycles that began in the last 12 months. Regularity needs 3 or more."""
    cycles = [c for c in valid_cycles(periods) if _within_last_year(c, today)]
    lengths = [c.length for c in cycles]
    ended = [n for p in periods if (n := period_length(p)) is not None and 1 <= n <= MAX_PERIOD_DAYS]
    if not lengths:
        return Averages(0, None, round(sum(ended) / len(ended), 1) if ended else None, None, None, None, None)
    spread = max(lengths) - min(lengths)
    regularity = None
    if len(lengths) >= REGULARITY_MIN_CYCLES:
        regularity = "regular" if spread <= variation_limit(age) else "irregular"
    return Averages(
        cycles_counted=len(lengths),
        cycle_length=round(sum(lengths) / len(lengths), 1),
        period_length=round(sum(ended) / len(ended), 1) if ended else None,
        shortest_cycle=min(lengths),
        longest_cycle=max(lengths),
        variation_days=spread,
        regularity=regularity,
    )


def warnings(
    periods: list[PeriodSpan],
    heavy_days_by_period: dict[date, int],
    today: date,
    age: int | None,
    usual_cycle_length: int | None,
) -> list[Warning]:
    """Advisory warnings (FIGO 2018). `heavy_days_by_period` maps a period's start date to how many of its days
    were logged as heavy flow. Wording is for a conversation with a doctor, never a diagnosis."""
    found: list[str] = []
    ordered = sorted_periods(periods)
    last_three = [c.length for c in valid_cycles(ordered)][-3:]
    if sum(1 for n in last_three if n < FREQUENT_UNDER_DAYS) >= 2:
        found.append("frequent")
    if sum(1 for n in last_three if n > INFREQUENT_OVER_DAYS) >= 2:
        found.append("infrequent")
    stats = averages(ordered, today, age)
    if stats.regularity == "irregular":
        found.append("irregular")
    recent_periods = [p for p in ordered if p.start <= today][-3:]
    for p in recent_periods:
        days = period_length(p)
        if days is None and p.end is None:
            days = (today - p.start).days + 1 if (today - p.start).days + 1 <= MAX_PERIOD_DAYS else None
        if days is not None and days > PROLONGED_OVER_DAYS:
            found.append("prolonged")
            break
    if any(heavy_days_by_period.get(p.start, 0) >= HEAVY_FLOW_DAYS for p in recent_periods):
        found.append("heavy")
    started = [p for p in ordered if p.start <= today]
    if started:
        since = (today - started[-1].start).days
        prediction = predict(started, usual_cycle_length)
        if since >= NO_PERIOD_DAYS:
            found.append("no_period_90")
        elif prediction is not None and (today - prediction.next_period).days >= LATE_TEST_DAYS:
            found.append("late_7")
    return [Warning(code, WARNING_TEXT[code]) for code in found]


def reminder_kind(prediction: Prediction | None, today: date, in_period: bool) -> str | None:
    """Which daily reminder applies today: 2 days before the period, or 1 or 3 days late. None otherwise."""
    if prediction is None or in_period:
        return None
    delta = (prediction.next_period - today).days
    return {2: "before_2", -1: "late_1", -3: "late_3"}.get(delta)


@dataclass(frozen=True)
class DayMarks:
    period: bool = False  # a logged period day
    predicted_period: bool = False
    fertile: bool = False
    ovulation: bool = False


def calendar_marks(
    periods: list[PeriodSpan],
    usual_cycle_length: int | None,
    usual_period_length: int | None,
    first: date,
    last: date,
    today: date,
) -> dict[date, DayMarks]:
    """What each day between `first` and `last` is: logged period, predicted period, fertile, ovulation."""
    marks: dict[date, dict[str, bool]] = {}

    def mark(day: date, key: str) -> None:
        if first <= day <= last:
            marks.setdefault(day, {})[key] = True

    for p in periods:
        end = effective_end(p, today, usual_period_length)
        stop = p.end if p.end is not None else min(end, today) if end else p.start
        day = p.start
        while day <= stop and (day - p.start).days < MAX_PERIOD_DAYS:
            mark(day, "period")
            day = add_days(day, 1)
    usual_days = max(MIN_USUAL_PERIOD_DAYS, min(usual_period_length or 5, MAX_PERIOD_DAYS))
    for prediction in future_predictions([p for p in periods if p.start <= today], usual_cycle_length):
        if prediction.next_period < today and (today - prediction.next_period).days > RECENT_CYCLES * 7:
            continue  # a prediction long past is not shown as if it were still ahead
        for offset in range(usual_days):
            mark(add_days(prediction.next_period, offset), "predicted_period")
        for offset in range(-FERTILE_BEFORE, FERTILE_AFTER + 1):
            mark(add_days(prediction.ovulation, offset), "fertile")
        mark(prediction.ovulation, "ovulation")
    return {
        d: DayMarks(
            period=m.get("period", False),
            predicted_period=m.get("predicted_period", False) and not m.get("period", False),
            fertile=m.get("fertile", False),
            ovulation=m.get("ovulation", False),
        )
        for d, m in marks.items()
    }


# --- insights: symptoms by phase and a tip for each phase ------------------------------------------------------------

PHASE_TIPS = {
    "menstrual": "Rest when you can, keep warm, and drink water. Iron-rich foods can help if your flow is heavy.",
    "follicular": "Energy often rises in this phase. It is a good time for exercise you enjoy and for new plans.",
    "fertile": "Your body is in its fertile window. Predictions are estimates and are not a way to prevent or plan a pregnancy.",
    "ovulation": "Ovulation is estimated, not measured. Some people feel a mild one-sided ache or see clearer discharge.",
    "luteal": "Tiredness, cravings and mood changes are common before a period. Sleep, gentle movement and regular meals can help.",
    "late": "A late period has many possible causes. If it is a week or more late, consider a pregnancy test.",
}


def phase_on(day: date, periods: list[PeriodSpan], usual_cycle: int | None, usual_period: int | None) -> str | None:
    """Which phase a past or present day was in, counted from the latest period that started on or before it. The
    cycle length is the real one when the next period is logged, otherwise her usual length."""
    ordered = merge_periods(periods)
    before = [p for p in ordered if p.start <= day]
    if not before:
        return None
    start = before[-1]
    index = ordered.index(start)
    following = ordered[index + 1] if index + 1 < len(ordered) else None
    length = (following.start - start.start).days if following else usual_cycle
    if not length or length < MIN_CYCLE_DAYS or length > MAX_CYCLE_DAYS:
        length = usual_cycle
    if not length:
        return None
    number = (day - start.start).days + 1
    bleeding = period_length(start) or usual_period or 5
    if number <= bleeding:
        return "menstrual"
    ovulation_day = length - LUTEAL_DAYS + 1  # day number of ovulation in this cycle
    if number == ovulation_day:
        return "ovulation"
    if ovulation_day - FERTILE_BEFORE <= number <= ovulation_day + FERTILE_AFTER:
        return "fertile"
    return "follicular" if number < ovulation_day else "luteal"


def symptoms_by_phase(
    logs: list[tuple[date, list[str]]], periods: list[PeriodSpan], usual_cycle: int | None, usual_period: int | None
) -> dict[str, list[tuple[str, int]]]:
    """For each phase, her most logged symptoms with how many days each was logged, most common first (top 4)."""
    counts: dict[str, dict[str, int]] = {}
    for day, symptoms in logs:
        phase = phase_on(day, periods, usual_cycle, usual_period)
        if phase is None:
            continue
        for symptom in symptoms:
            counts.setdefault(phase, {}).setdefault(symptom, 0)
            counts[phase][symptom] += 1
    return {phase: sorted(found.items(), key=lambda item: (-item[1], item[0]))[:4] for phase, found in counts.items()}
