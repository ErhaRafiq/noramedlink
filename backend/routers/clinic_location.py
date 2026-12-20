"""A doctor's clinic location: address search, and saving the chosen place (doctors only).

The address search goes through services/geocoding.py (one provider, rate limited, Pakistan only). The chosen place
is saved in the doctor's profile: the clinic name and city in the existing fields, the street address in
`clinic_address`, and the coordinates in `base_latitude` / `base_longitude`, which the home-visit service already reads.
Patients never see these coordinates.
"""

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor
from models import DoctorProfile, User
from rate_limit import PLACES_LIMIT, limiter
from schemas import ClinicLocationIn, ClinicLocationOut, PlaceOut
from services import audit, geocoding

router = APIRouter(prefix="/doctor", tags=["clinic-location"])


def _profile(db: Session, doctor: User) -> DoctorProfile:
    profile = db.query(DoctorProfile).filter(DoctorProfile.user_id == doctor.id).first()
    if profile is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doctor profile not found.")
    return profile


def _out(profile: DoctorProfile) -> ClinicLocationOut:
    return ClinicLocationOut(
        clinic_name=profile.hospital_name,
        address=profile.clinic_address,
        city=profile.city,
        latitude=profile.base_latitude,
        longitude=profile.base_longitude,
    )


def _place_out(place: geocoding.Place) -> PlaceOut:
    return PlaceOut(
        name=place.name, address=place.address, city=place.city, latitude=place.latitude, longitude=place.longitude
    )


@router.get("/places/search", response_model=list[PlaceOut])
@limiter.limit(PLACES_LIMIT)
async def search_places(
    request: Request, q: str = Query(min_length=1, max_length=200), doctor: User = Depends(require_doctor)
):
    """Suggestions for what the doctor has typed, in Pakistan only. Nothing is stored or logged."""
    try:
        return [_place_out(p) for p in await geocoding.search(q)]
    except geocoding.GeocodingUnavailable as error:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)) from error


@router.get("/places/reverse", response_model=PlaceOut)
@limiter.limit(PLACES_LIMIT)
async def reverse_place(
    request: Request,
    lat: float = Query(ge=-90, le=90),
    lon: float = Query(ge=-180, le=180),
    doctor: User = Depends(require_doctor),
):
    """The address of a spot (for "Use my current location"). Refused outside Pakistan."""
    if not geocoding.in_pakistan(lat, lon):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="That spot is outside Pakistan.")
    try:
        place = await geocoding.reverse(lat, lon)
    except geocoding.GeocodingUnavailable as error:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)) from error
    if place is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No address was found for that spot.")
    return _place_out(place)


@router.get("/clinic-location", response_model=ClinicLocationOut)
def get_clinic_location(doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    return _out(_profile(db, doctor))


@router.put("/clinic-location", response_model=ClinicLocationOut)
def save_clinic_location(
    payload: ClinicLocationIn, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Save the chosen clinic. The coordinates must be in Pakistan."""
    if not geocoding.in_pakistan(payload.latitude, payload.longitude):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="The pin must be in Pakistan.")
    profile = _profile(db, doctor)
    profile.hospital_name = payload.clinic_name
    profile.clinic_address = payload.address
    profile.city = payload.city
    profile.base_latitude = payload.latitude
    profile.base_longitude = payload.longitude
    audit.record(
        db, doctor, "doctor.clinic_location_change", target_type="doctor_profile", target_id=profile.id, commit=False
    )
    db.commit()
    db.refresh(profile)
    return _out(profile)
