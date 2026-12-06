"""The clinic list for a patient's place: nearest first, optionally one specialty group."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from models import ClinicListing
from services.clinic_directory import SOURCE
from services.clinic_directory.schemas import ClinicOut, ClinicPage, SpecialtyOut
from services.clinic_directory.specialties import GROUPS, label
from services.home_visits.geo import haversine_km

NOTICE = (
    "Real clinics and doctors near you (unverified, not on Nora, call them directly). "
    "These are public Google Maps listings. Nora has not checked them, they have not agreed to take requests here, "
    "and nothing on this list is sent to them."
)


def _distance_label(km: float) -> str:
    return "straight-line distance, less than 0.1 km" if km < 0.1 else f"straight-line distance, about {km:.1f} km"


def nearby(
    db: Session, latitude: float, longitude: float, specialty: str | None, limit: int, offset: int
) -> ClinicPage:
    rows = list(db.scalars(select(ClinicListing)))
    counts: dict[str, int] = {}
    for row in rows:
        counts[row.specialty] = counts.get(row.specialty, 0) + 1
    chosen = [r for r in rows if specialty is None or r.specialty == specialty]
    measured = sorted(
        ((haversine_km(latitude, longitude, r.latitude, r.longitude), r) for r in chosen), key=lambda x: (x[0], x[1].id)
    )
    page = measured[offset : offset + limit]
    items = [
        ClinicOut(
            id=r.id,
            name=r.title,
            category=r.category,
            specialty=r.specialty,
            specialty_label=label(r.specialty),
            address=r.address,
            phone=r.phone,
            google_rating=r.rating,
            google_review_count=r.review_count,
            latitude=r.latitude,
            longitude=r.longitude,
            distance_km=round(km, 1),
            distance=_distance_label(round(km, 1)),
        )
        for km, r in page
    ]
    collected = db.scalar(select(func.max(ClinicListing.collected_on)))
    return ClinicPage(
        items=items,
        total=len(chosen),
        limit=limit,
        offset=offset,
        specialties=[SpecialtyOut(key=k, label=GROUPS[k], count=counts[k]) for k in GROUPS if counts.get(k)],
        source=SOURCE,
        collected_on=collected,
        notice=NOTICE,
    )
