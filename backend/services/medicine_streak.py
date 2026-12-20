"""The medicine streak: how many days in a row every scheduled dose was taken.

Pure rules (no database, no clock): the router gives it one row per scheduled dose and today's local date.

- A day is *complete* when it had at least one scheduled dose and every one of them was taken.
- A day with doses that were skipped or missed is *broken*.
- A day with no scheduled dose is neutral: it neither counts nor breaks the streak.
- Today is neutral while it is still unfinished (a dose not yet taken, skipped or missed does not break it);
  it counts as soon as every one of today's doses is taken.
- Only taken doses count: a skipped dose is an honest "no", never a taken one.
"""

from collections import defaultdict
from collections.abc import Iterable
from datetime import date, timedelta

MILESTONES = (7, 30, 100)


def streaks(doses: Iterable[tuple[date, str]], today: date) -> dict:
    """`doses`: (local date, status) per scheduled dose. Returns the current and best streak and today's counts."""
    by_day: dict[date, list[str]] = defaultdict(list)
    for day, status in doses:
        by_day[day].append(status)

    def state(day: date) -> str:
        rows = by_day.get(day)
        if not rows:
            return "none"
        if all(s == "TAKEN" for s in rows):
            return "complete"
        if day == today and not any(s in ("SKIPPED", "MISSED") for s in rows):
            return "open"  # today is not over: a dose still to take does not break the streak
        return "broken"

    days = sorted(by_day)
    best = run = 0
    for day in days:
        s = state(day)
        if s == "complete":
            run += 1
            best = max(best, run)
        elif s == "broken":
            run = 0

    current = 0
    day = today
    while day >= (days[0] if days else today):
        s = state(day)
        if s == "complete":
            current += 1
        elif s == "broken":
            break
        day -= timedelta(days=1)
    best = max(best, current)

    todays = by_day.get(today, [])
    return {
        "current_streak": current,
        "best_streak": best,
        "today_taken": sum(1 for s in todays if s == "TAKEN"),
        "today_total": len(todays),
        "milestones_reached": [m for m in MILESTONES if best >= m],
    }
