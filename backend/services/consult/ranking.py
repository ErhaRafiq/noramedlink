"""Transparent ranking of consultation candidates (stage 6).

A fixed weighted sum of factors that are each shown with their value, weight and contribution. Nothing is learned from
data and nothing is a probability. The weights are `consult_ranking_weights.csv` (an app rule (demo), summing to 1).

Why this is not the existing ranker (`services/mscie/alternatives.py`): that one ranks substitutes for one flagged
medicine and weighs renal fit, which does not describe a first choice for a diagnosis. It stays untouched, and its
`_previous` helper (a previous good or bad response) is reused here so both rank that factor the same way.

Safety comes first. Candidates are ordered by their safety group (no rule triggered, then review required, then
insufficient information, then interaction warning) and only then by score, so a high score can never lift a candidate
over one that is clearer. A candidate with a contraindication is not ranked at all.
"""

from __future__ import annotations

from functools import cache
from typing import Any

from services.knowledge.tables import records
from services.mscie.alternatives import _previous
from services.mscie.engine import PatientContext

from . import safety

TIER_VALUE = {"first_line": 1.0, "alternative": 0.75, "second_line": 0.6, "consider": 0.5}
SAFETY_VALUE = {safety.CLEAR: 1.0, safety.REVIEW: 0.6, safety.INSUFFICIENT: 0.4, safety.INTERACTION: 0.3}
SAFETY_GROUP = {safety.CLEAR: 0, safety.REVIEW: 1, safety.INSUFFICIENT: 2, safety.INTERACTION: 3}
SIMPLICITY = {1: 1.0, 2: 0.8, 3: 0.6}
NOTE = (
    "The order is a fixed weighted sum of the factors shown; it is not learned from data and is not a probability of "
    "benefit. Safety groups come first: a higher score never lifts a candidate over a clearer one."
)


@cache
def weights() -> dict[str, float]:
    return {row["factor"]: float(row["weight"]) for row in records("consult_ranking_weights")}


def _previous_response(components: list[str], context: PatientContext) -> tuple[float, str]:
    named = [c for c in components if not c.startswith("class:")]
    if not named:
        return 0.6, "no response data for a class or a test"
    results = [_previous(name, context) for name in named]
    return min(results, key=lambda r: r[0])


def score(candidate: dict[str, Any], context: PatientContext, fit: float) -> dict[str, Any]:
    """Factors with value, weight and contribution, and the total. Called only for a candidate without a contraindication."""
    safe = candidate["safety"]
    components = candidate["components"]
    tier = candidate["tier_class"]
    expected_checks = safe["expected_checks"]
    information = 1.0 if not expected_checks else max(0.0, 1 - len(safe["missing"]) / expected_checks)
    previous_value, previous_reason = _previous_response(components, context)
    parts = max(len(components), 1)
    values = {
        "guideline_tier": (TIER_VALUE[tier], f"the guideline's own wording: {candidate['tier']}"),
        "safety": (SAFETY_VALUE[safe["status"]], safe["label"]),
        "patient_fit": (fit, f"{round(fit * 100)}% of the pathway's conditions confirmed"),
        "information": (
            information,
            "all checks had their data"
            if information == 1.0
            else f"missing: {len(safe['missing'])} of {expected_checks} checks",
        ),
        "previous_response": (previous_value, previous_reason),
        "simplicity": (SIMPLICITY.get(parts, 0.4), f"{parts} part{'s' if parts != 1 else ''}"),
    }
    weight = weights()
    factors = [
        {
            "factor": name,
            "value": round(value, 3),
            "weight": weight[name],
            "contribution": round(value * weight[name], 3),
            "reason": reason,
        }
        for name, (value, reason) in values.items()
    ]
    return {"score": round(sum(f["contribution"] for f in factors), 3), "factors": factors}


def order(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Safety group first, then score, then name (so the order never depends on input order)."""
    ranked = sorted(candidates, key=lambda c: (SAFETY_GROUP[c["safety"]["status"]], -c["ranking"]["score"], c["name"]))
    for position, candidate in enumerate(ranked, start=1):
        candidate["ranking"]["rank"] = position
    return ranked
