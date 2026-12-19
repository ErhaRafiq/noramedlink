"""DRAP registration numbers for the generics in the consultation knowledge base (hand-verified table).

`consult_drap_registrations.csv` has one row per generic. DRAP's Registered Drugs Index has no published download, API or
reuse licence, so it is never scraped: a person looks each product up on eapp.dra.gov.pk and types the brand, strength,
form, registration number, the date and their name. A row without all of these reads "DRAP registration not verified".
A number is never guessed, copied from another source or filled in by a program.
"""

from __future__ import annotations

import re
from functools import cache
from typing import Any

from services.knowledge.tables import records

NOT_VERIFIED = "DRAP registration not verified"
DISCLAIMER = (
    "Source: DRAP Registered Drugs Index. DRAP describes it as a provisional list and takes no responsibility for its "
    "completeness or accuracy. Check the registration on DRAP's own site before relying on it."
)
_REQUIRED = ("brand", "strength", "form", "drap_registration_no", "verified_date", "verified_by")


def is_verified(row: dict[str, Any]) -> bool:
    return all(str(row.get(k, "")).strip() for k in _REQUIRED)


@cache
def rows() -> list[dict[str, Any]]:
    return records("consult_drap_registrations")


def _words(text: str) -> set[str]:
    return set(re.findall(r"[a-z]+", text.lower()))


def lookup(name: str, components: list[str] | None = None) -> dict[str, Any]:
    """The registration view for one option. A class or a regimen names no single product, so it says so."""
    words = _words(name) | {w for c in components or [] for w in _words(c)}
    matched = [r for r in rows() if r["generic"].lower() in words]
    if not matched:
        return {
            "status": "not_applicable",
            "text": "A class or regimen has no single registration: check the registration of the product you choose.",
            "products": [],
            "disclaimer": DISCLAIMER,
        }
    verified = [r for r in matched if is_verified(r)]
    products = [
        {k: r[k] for k in ("generic", "brand", "strength", "form", "drap_registration_no", "verified_date")}
        for r in verified
    ]
    if not verified:
        return {
            "status": "not_verified",
            "text": NOT_VERIFIED,
            "products": [],
            "generics": [r["generic"] for r in matched],
            "disclaimer": DISCLAIMER,
        }
    return {
        "status": "verified" if len(verified) == len(matched) else "partly_verified",
        "text": "DRAP registration verified by hand" if len(verified) == len(matched) else NOT_VERIFIED,
        "products": products,
        "disclaimer": DISCLAIMER,
    }
