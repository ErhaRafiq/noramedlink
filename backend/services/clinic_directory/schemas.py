"""Response models of the clinic list. There is deliberately no PMDC, verified, doctor or request field here."""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel


class ClinicOut(BaseModel):
    id: int
    name: str
    category: str | None
    specialty: str  # the filter group's key
    specialty_label: str
    address: str | None
    phone: str | None  # None: the listing has no phone number
    google_rating: float | None  # Google's rating, not ours
    google_review_count: int
    latitude: float
    longitude: float
    distance_km: float  # straight line, to the nearest 0.1 km
    distance: str


class SpecialtyOut(BaseModel):
    key: str
    label: str
    count: int


class ClinicPage(BaseModel):
    items: list[ClinicOut]
    total: int
    limit: int
    offset: int
    specialties: list[SpecialtyOut]
    source: str
    collected_on: date | None
    notice: str
