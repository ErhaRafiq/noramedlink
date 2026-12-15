"""The safety filter for consultation candidates (stage 5).

It reuses the medication-safety engine (MSCIE) as it is: the curated interaction rules with the DDInter pairs behind
them, allergy and cross-reactivity rules, duplicate classes, and the lab and condition contraindications that exist in
`contraindications.csv`. Nothing is added to those tables here and there is no adverse-event model and no numeric risk
score: a candidate gets one of five plain statuses and the rule behind it.

A check that could not run is never shown as a clean result. A medicine the tables do not know, a class that can only be
checked as a class, a missing allergy list or a missing kidney value each stop a candidate from reading "No rule
triggered".
"""

from __future__ import annotations

from datetime import date
from typing import Any

from config import settings
from services.knowledge.tables import records
from services.mscie import engine
from services.mscie.engine import Med, PatientContext, Proposed

CONTRAINDICATION = "contraindication_detected"
INTERACTION = "interaction_warning"
REVIEW = "review_required"
INSUFFICIENT = "insufficient_information"
CLEAR = "no_rule_triggered"

LABELS = {
    CONTRAINDICATION: "Contraindication detected",
    INTERACTION: "Interaction warning",
    REVIEW: "Review required",
    INSUFFICIENT: "Insufficient patient information",
    CLEAR: "No rule triggered",
}
# Worst first: the status of a candidate is the worst of its parts.
PRECEDENCE = [CONTRAINDICATION, INTERACTION, REVIEW, INSUFFICIENT, CLEAR]
CLEAR_NOTE = (
    "No rule in the app's safety tables was triggered. This is not a statement that the medicine is safe: the tables "
    "are demonstration data and cover only some medicines, conditions and tests."
)


def _slim(alert: dict[str, Any], component: str) -> dict[str, Any]:
    keys = (
        "rule_id",
        "kind",
        "severity",
        "title",
        "effect",
        "management",
        "evidence",
        "sources",
        "requires_justification",
    )
    return {**{k: alert[k] for k in keys}, "component": component}


def _lab_tests(med: Med) -> list[str]:
    """Lab tests that a contraindication rule for this medicine reads."""
    tests: list[str] = []
    for row in records("contraindications"):
        test = row["lab_test"]
        if (
            test
            and engine.matches(row["drug"], med)
            and not (row["exclude"] and row["exclude"] in med.generics)
            and test not in tests
        ):
            tests.append(test)
    return tests


def _lab_missing(med: Med, context: PatientContext, today: date) -> list[str]:
    """Lab tests that a contraindication rule for this medicine reads, but that are missing or too old to read."""
    missing = []
    for test in _lab_tests(med):
        lab = context.labs.get(test)
        stale = False
        if lab is not None and lab.get("date"):
            stale = (today - date.fromisoformat(str(lab["date"])[:10])).days > settings.creatinine_max_age_days
        if (lab is None or stale or not lab.get("date")) and test not in missing:
            missing.append(test)
    return missing


def _worst_status(parts: list[str]) -> str:
    return min(parts, key=PRECEDENCE.index) if parts else CLEAR


def check(entry: dict[str, Any], context: PatientContext, today: date) -> dict[str, Any]:
    """Safety result for one candidate (its `components`, from the knowledge base)."""
    components: list[str] = entry["components"]
    kind = entry["kind"]
    if not components:
        if kind == "action":
            return _result(
                CLEAR, [], [], ["No medicine is proposed (this is a test), so there is nothing to check."], [], []
            )
        return _result(
            REVIEW, [], [], [],
            ["The knowledge base names no specific medicine for this recommendation, so no safety rule could be run."], [],
        )  # fmt: skip

    resolved: list[tuple[str, Med | None]] = []
    for name in components:
        resolved.append((name, None if name.startswith("class:") else engine.resolve(name, "this candidate")))
    named = [m for _, m in resolved if m is not None]
    expected = 1 + sum(len(_lab_tests(m)) for m in named)  # the allergy list, and each lab a rule reads
    alerts: list[dict[str, Any]] = []
    checked: list[str] = []
    not_checked: list[str] = []
    missing: list[str] = []
    for name, med in resolved:
        others = [*context.medicines, *(m for m in named if m is not med)]
        if med is None:
            klass = name.removeprefix("class:")
            alerts += [_slim(a, klass) for a in engine.check_class(klass, others, context)]
            not_checked.append(
                f"{klass}: checked as a class only; rules for a named medicine and doses run when one is chosen"
            )
            checked.append(f"{klass} (class)")
            continue
        found = engine.check_item(med, Proposed(medicine=name), others, context)
        for alert in found:
            if alert["kind"] == "no_data":
                not_checked.append(f"{med.label}: not fully covered by the safety tables ({alert['title']})")
            else:
                alerts.append(_slim(alert, med.label))
        if med.known and not med.interactions_only:
            checked.append(med.label)
        for test in _lab_missing(med, context, today):
            missing.append(
                f"{test} (a rule for {med.label} reads it): none on the record or older than {settings.creatinine_max_age_days} days"
            )
    if context.allergy_status == "not_recorded":
        missing.append("allergy list: none on the record")
    return _result(None, alerts, checked, [], not_checked, missing, expected)


def _result(
    status: str | None,
    alerts: list[dict[str, Any]],
    checked: list[str],
    notes: list[str],
    not_checked: list[str],
    missing: list[str],
    expected: int = 0,
) -> dict[str, Any]:
    parts: list[str] = []
    for alert in alerts:
        if alert["kind"] in ("contraindication", "allergy") and alert["severity"] in ("contraindicated", "major"):
            parts.append(CONTRAINDICATION)
        elif alert["kind"] == "interaction":
            parts.append(INTERACTION)
        else:
            parts.append(REVIEW)
    if not_checked:
        parts.append(REVIEW)
    if missing:
        parts.append(INSUFFICIENT)
    final = status or _worst_status(parts)
    blocked = final == CONTRAINDICATION or any(a["severity"] == "contraindicated" for a in alerts)
    return {
        "status": final,
        "label": LABELS[final],
        "blocked": blocked,  # a contraindication or a contraindicated pair: it cannot be selected here
        "alerts": alerts,
        "checked": checked,
        "not_checked": not_checked,
        "missing": missing,
        "expected_checks": expected,
        "notes": notes + ([CLEAR_NOTE] if final == CLEAR and not notes else []),
    }
