"""Turns the scraped CSV rows into clean directory rows, and says why each skipped row was skipped.

Shared by the import script and the tests. No database and no network here. A row is skipped, never silently
repaired, when it is not a real clinic in Islamabad: outside the city, online-only, or not a clinic at all.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field

from services.clinic_directory.specialties import group_for

# Islamabad Capital Territory with a margin (B-17 in the west to the Margalla and Bahria Town edges).
MIN_LAT, MAX_LAT = 33.45, 33.85
MIN_LON, MAX_LON = 72.70, 73.40

NOT_CLINIC_CATEGORIES = {"apartment building", "apartment complex", "housing complex", "building"}
# A listing with no category is kept only when its name says it is a clinic or a doctor.
CLINIC_WORDS = re.compile(
    r"\b(clinic|hospital|doctor|dr\.?|medical|medicine|health|care|centre|center|physician|surgeon|specialist|dental|"
    r"dentist|skin|child|children|diabet|heart|eye|ent|ortho|psychiatr|psycholog|gynae|gynec|pediatric|paediatric|"
    r"consultant|homeo|physio|therapy|diagnostic|lab)\b",
    re.IGNORECASE,
)
ONLINE_ONLY = re.compile(r"online\s+(consultation|doctor|clinic|only)|\(online", re.IGNORECASE)
PHONE_ALLOWED = re.compile(r"^[0-9+()\- ]+$")


@dataclass(frozen=True)
class Clean:
    listing_key: str
    title: str
    category: str | None
    specialty: str
    address: str | None
    phone: str | None
    rating: float | None
    review_count: int
    latitude: float
    longitude: float


@dataclass
class Result:
    kept: list[Clean] = field(default_factory=list)
    skipped: list[tuple[str, str]] = field(default_factory=list)  # (title, reason)

    def reasons(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for _, reason in self.skipped:
            counts[reason] = counts.get(reason, 0) + 1
        return counts


def _text(value: object) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def clean_phone(value: object) -> str | None:
    phone = _text(value)
    digits = re.sub(r"\D", "", phone)
    if not phone or not PHONE_ALLOWED.match(phone) or not 7 <= len(digits) <= 15:
        return None
    return phone[:40]


def listing_key(title: str, latitude: float, longitude: float) -> str:
    """The same listing always gets the same key, so importing twice updates rows instead of duplicating them."""
    raw = f"{title.lower()}|{latitude:.5f}|{longitude:.5f}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _number(value: object) -> float | None:
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    return number if number == number and abs(number) != float("inf") else None


def clean_rows(rows: list[dict[str, str]]) -> Result:
    result = Result()
    seen: set[str] = set()
    for row in rows:
        title = _text(row.get("title"))
        category = _text(row.get("category")) or None
        shown = title or "(no name)"
        lat, lon = _number(row.get("latitude")), _number(row.get("longitude"))
        address = _text(row.get("address")) or None

        def skip(reason: str, shown: str = shown) -> None:
            result.skipped.append((shown, reason))

        if not title:
            skip("no name")
        elif lat is None or lon is None:
            skip("no usable location")
        elif ONLINE_ONLY.search(title) and not address:
            # "Online consultation" in the name with no street address: nowhere to call at. A doctor who also has a
            # real address in Islamabad stays in the list.
            skip("online consultation only (no street address)")
        elif not (MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON):
            skip("outside Islamabad")
        elif category and category.lower() in NOT_CLINIC_CATEGORIES:
            skip("not a clinic (a building)")
        elif not category and not CLINIC_WORDS.search(title):
            skip("no category and the name does not look like a clinic")
        else:
            key = listing_key(title, lat, lon)
            if key in seen:
                skip("duplicate listing")
                continue
            seen.add(key)
            rating = _number(row.get("review_rating"))
            reviews = _number(row.get("review_count"))
            count = max(0, int(reviews)) if reviews is not None else 0
            result.kept.append(
                Clean(
                    listing_key=key,
                    title=title[:250],
                    category=category[:120] if category else None,
                    specialty=group_for(category, title),
                    address=address[:600] if address else None,
                    phone=clean_phone(row.get("phone")),
                    rating=round(rating, 1) if rating is not None and 0 < rating <= 5 and count > 0 else None,
                    review_count=count,
                    latitude=lat,
                    longitude=lon,
                )
            )
    return result
