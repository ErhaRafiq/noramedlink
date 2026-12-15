"""The demonstration medicine knowledge base for consultations (stage 4): pathways, gates and entries.

Three CSV files in services/knowledge/data (data card: README.md there):
- consult_pathways.csv   the diagnoses (ICD-10-CM codes) a pathway covers, and who it is written for.
- consult_gates.csv      conditions checked BEFORE any medicine is offered: a gate can end the pathway with no medicine
                         (for example NICE's "do not offer an antibiotic prescription"), or send the person to a doctor.
- consult_medicines.csv  one row per medicine (or class, or regimen) per source. A `primary` row is a recommendation of
                         a clinical guideline and decides eligibility (one row per way to qualify); an
                         `exclusion_source` row only carries the guideline text behind an exclusion; a `listing` row
                         records that the same medicine is on the WHO model list or the national (DRAP) list, with
                         that list's own wording.

Every row names its source (organisation, document, section or recommendation number, date) and quotes the source
text. Nothing here is invented, nothing is clinically reviewed: the whole table is a demonstration knowledge base.
"""

from __future__ import annotations

from functools import cache
from typing import Any

from services.knowledge.tables import records, split_list

KB_VERSION = "consult-kb-1"
DEMO_NOTICE = (
    "Demonstration knowledge base for a student project: built from the cited guideline texts, not clinically reviewed "
    "and not an approved formulary. Every candidate needs the treating doctor's own judgement."
)
TIER_CLASSES = ("first_line", "alternative", "second_line", "consider")


@cache
def pathways() -> dict[str, dict[str, Any]]:
    out = {}
    for row in records("consult_pathways"):
        out[row["pathway"]] = {**row, "icd10": split_list(row["icd10"])}
    return out


@cache
def gates() -> list[dict[str, Any]]:
    return [
        {**row, "when": split_list(row["when"]), "when_any": split_list(row["when_any"])}
        for row in records("consult_gates")
    ]


@cache
def entries() -> list[dict[str, Any]]:
    out = []
    for row in records("consult_medicines"):
        out.append(
            {
                **row,
                "requires": split_list(row["requires"]),
                "excludes": split_list(row["excludes"]),
                "doctor_confirms": [c.strip() for c in row["doctor_confirms"].split(" // ") if c.strip()],
                "components": split_list(row["components"]),
            }
        )
    return out


def code_matches(pattern: str, code: str) -> bool:
    """A pattern is a whole code ("I10", "J02.9") or a category ("E11": every E11.x)."""
    return code == pattern or (len(pattern) == 3 and code.startswith(pattern))


def pathway_for(code: str) -> dict[str, Any] | None:
    for pathway in pathways().values():
        if any(code_matches(pattern, code) for pattern in pathway["icd10"]):
            return pathway
    return None


def groups(pathway_id: str) -> dict[str, list[dict[str, Any]]]:
    """The pathway's candidates: group id -> its rows (the primary row first, then the listings)."""
    found: dict[str, list[dict[str, Any]]] = {}
    for row in entries():
        if row["pathway"] == pathway_id:
            found.setdefault(row["group"], []).append(row)
    order = {"primary": 0, "exclusion_source": 1, "listing": 2}
    for rows in found.values():
        rows.sort(key=lambda r: order[r["role"]])
    return found
