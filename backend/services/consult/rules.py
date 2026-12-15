"""Reading the knowledge base's eligibility tokens against one patient (stage 4).

Every token answers one of three things: `met`, `not_met` or `unknown`. Unknown is never turned into "met" or "not met"
to make a candidate look cleaner: it becomes "insufficient patient information" and says what is missing.

Tokens (the `requires` and `excludes` columns of consult_medicines.csv, `when` and `when_any` of consult_gates.csv):
  age>=18  age<55                      from the profile's date of birth
  sex:female                           from the profile
  pregnancy:pregnant | not_pregnant    the pregnancy field; for a woman of 12 to 55 with none recorded it is unknown
  cond:<name>                          a condition on the record (names of the conditions table); a condition that is not
                                       on the record counts as "not met", which only says it was not recorded
  allergy:<class>                      an allergy of that class (penicillin); unknown while no allergy list exists
  active_class:<class>                 a current medicine of that class
  lab:eGFR>=45                         the latest value, only when it is recent (`creatinine_max_age_days`); else unknown
  input:<key><op><value>               something the doctor entered for this consultation (the assessment)
  metformin_unsuitable                 the safety tables contraindicate metformin for this patient, or the doctor says so
  not:<token>                          the opposite of met / not met (unknown stays unknown)
  a|b                                  either one
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from config import settings
from services.mscie.engine import PatientContext

MET, NOT_MET, UNKNOWN = "met", "not_met", "unknown"
_OPS = re.compile(r"^(?P<left>[A-Za-z_]+)(?P<op>>=|<=|<|>|=)(?P<right>.+)$")


def _compare(left: float | str, op: str, right: str) -> bool:
    if op == "=":
        return str(left) == right
    a, b = float(left), float(right)
    return {">=": a >= b, "<=": a <= b, "<": a < b, ">": a > b}[op]


def _fmt_input(key: str) -> str:
    return key.replace("_", " ")


class Patient:
    """The record (as the medication check reads it) plus what the doctor entered for this consultation."""

    def __init__(
        self, context: PatientContext, assessment: dict[str, Any], today: date, metformin_blocked: bool = False
    ):
        self.context = context
        self.assessment = {k: v for k, v in (assessment or {}).items() if v is not None}
        self.today = today
        self.metformin_blocked = metformin_blocked

    # -- one token ---------------------------------------------------------------------------------------------
    def evaluate(self, token: str) -> tuple[str, str]:
        """(state, reason). The reason is short, in words a doctor can check."""
        token = token.strip()
        if "|" in token:
            results = [self.evaluate(part) for part in token.split("|")]
            for state, reason in results:
                if state == MET:
                    return MET, reason
            if all(state == NOT_MET for state, _ in results):
                return NOT_MET, " and ".join(reason for _, reason in results)
            return UNKNOWN, " or ".join(reason for state, reason in results if state == UNKNOWN)
        if token.startswith("not:"):
            state, reason = self.evaluate(token.removeprefix("not:"))
            return {MET: NOT_MET, NOT_MET: MET, UNKNOWN: UNKNOWN}[state], reason
        if token.startswith("age"):
            return self._age(token)
        if token.startswith("sex:"):
            return self._sex(token)
        if token.startswith("pregnancy:"):
            return self._pregnancy(token)
        if token.startswith("cond:"):
            return self._condition(token.removeprefix("cond:"))
        if token.startswith("allergy:"):
            return self._allergy(token.removeprefix("allergy:"))
        if token.startswith("active_class:"):
            return self._active_class(token.removeprefix("active_class:"))
        if token.startswith("lab:"):
            return self._lab(token.removeprefix("lab:"))
        if token.startswith("input:"):
            return self._input(token.removeprefix("input:"))
        if token == "metformin_unsuitable":
            return self._metformin()
        raise ValueError(f"unknown token: {token}")

    def _age(self, token: str) -> tuple[str, str]:
        match = _OPS.match(token)
        if not match or match["left"] != "age":
            raise ValueError(f"bad token: {token}")
        age = self.context.age
        if age is None:
            return UNKNOWN, "age is not on the record"
        return (MET if _compare(age, match["op"], match["right"]) else NOT_MET), f"age {age}"

    def _sex(self, token: str) -> tuple[str, str]:
        wanted = token.removeprefix("sex:")
        sex = self.context.sex
        if sex is None:
            return UNKNOWN, "sex is not on the record"
        return (MET if sex == wanted else NOT_MET), f"recorded sex: {sex}"

    def _pregnancy(self, token: str) -> tuple[str, str]:
        wanted = token.removeprefix("pregnancy:")
        status = self.context.pregnancy
        if status == "not_recorded":
            age, sex = self.context.age, self.context.sex
            if sex == "male" or (age is not None and (age < 12 or age > 55)):
                status = "not_pregnant"  # an app rule (demo): pregnancy status is only asked for women of 12 to 55
            else:
                return UNKNOWN, "pregnancy status is not recorded"
        return (MET if status == wanted else NOT_MET), f"pregnancy status: {status.replace('_', ' ')}"

    def _condition(self, name: str) -> tuple[str, str]:
        found = [c for c in self.context.conditions if c["name"] == name]
        if found:
            return MET, f"{name} on the record ({found[0]['source']})"
        return NOT_MET, f"{name} is not on the record"

    def _allergy(self, klass: str) -> tuple[str, str]:
        for allergy in self.context.allergies:
            if klass in allergy.get("classes", ()) or klass in allergy.get("generics", ()):
                return MET, f"{allergy['name']} allergy on the record ({allergy['source']})"
        if self.context.allergy_status == "not_recorded":
            return UNKNOWN, "no allergy list on the record"
        return NOT_MET, f"no {klass} allergy on the record"

    def _active_class(self, klass: str) -> tuple[str, str]:
        for med in self.context.medicines:
            if klass in med.classes:
                return MET, f"taking {med.label} ({klass})"
        return NOT_MET, f"no current {klass} on the record"

    def _lab(self, rest: str) -> tuple[str, str]:
        match = re.match(r"^(?P<test>[A-Za-z]+)(?P<op>>=|<=|<|>)(?P<value>[\d.]+)$", rest)
        if not match:
            raise ValueError(f"bad token: lab:{rest}")
        lab = self.context.labs.get(match["test"])
        if lab is None:
            return UNKNOWN, f"no {match['test']} on the record"
        when = lab.get("date")
        if when:
            age_days = (self.today - date.fromisoformat(str(when)[:10])).days
            if age_days > settings.creatinine_max_age_days:
                return (
                    UNKNOWN,
                    f"the latest {match['test']} ({lab['value']:g}, {when}) is older than {settings.creatinine_max_age_days} days",
                )
        else:
            return UNKNOWN, f"the latest {match['test']} has no date"
        ok = _compare(lab["value"], match["op"], match["value"])
        return (MET if ok else NOT_MET), f"{match['test']} {lab['value']:g} on {when}"

    def _input(self, rest: str) -> tuple[str, str]:
        match = _OPS.match(rest)
        if not match:
            raise ValueError(f"bad token: input:{rest}")
        key = match["left"]
        value = self.assessment.get(key)
        if value is None:
            return UNKNOWN, f"{_fmt_input(key)} not entered"
        if isinstance(value, bool):
            value = "yes" if value else "no"
        return (MET if _compare(value, match["op"], match["right"]) else NOT_MET), f"{_fmt_input(key)}: {value}"

    def _metformin(self) -> tuple[str, str]:
        if self.assessment.get("metformin_not_tolerated") in (True, "yes"):
            return MET, "the doctor entered: metformin not tolerated"
        if self.metformin_blocked:
            return MET, "the safety tables contraindicate metformin for this patient"
        return NOT_MET, "metformin is not shown to be unsuitable"

    # -- a list of tokens --------------------------------------------------------------------------------------
    def check_all(self, tokens: list[str]) -> dict[str, list[dict[str, str]]]:
        """Every token with its state, split by state: met / not_met / unknown (each {token, reason})."""
        out: dict[str, list[dict[str, str]]] = {MET: [], NOT_MET: [], UNKNOWN: []}
        for token in tokens:
            state, reason = self.evaluate(token)
            out[state].append({"token": token, "reason": reason})
        return out
