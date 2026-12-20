from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor
from models import User
from schemas import AvailabilityIn, AvailabilityOut, AvailabilityWindow
from services import scheduling

router = APIRouter(prefix="/doctor", tags=["doctor"])


@router.get("/dashboard")
def doctor_dashboard(current_user: User = Depends(require_doctor)):
    """The signed-in doctor's profile. Appointments, patients and counts come from /doctor/overview."""
    profile = current_user.doctor_profile
    return {
        "doctor": {
            "id": current_user.id,
            "full_name": current_user.full_name,
            "email": current_user.email,
            "phone": current_user.phone,
            "specialization": profile.specialization if profile else "",
            "hospital_name": profile.hospital_name if profile else "",
            "verification_status": profile.verification_status if profile else "pending",
            "consultation_fee": profile.consultation_fee if profile else None,
        },
    }


def availability_out(rows, appointment_minutes: int, gap_minutes: int) -> AvailabilityOut:
    ordered = sorted(rows, key=lambda r: (r.weekday, r.start_time))
    return AvailabilityOut(
        timezone=scheduling.CLINIC_TZ_NAME,
        slot_choices=list(scheduling.SLOT_CHOICES),
        gap_choices=list(scheduling.GAP_CHOICES),
        appointment_minutes=appointment_minutes,
        gap_minutes=gap_minutes,
        windows=[
            AvailabilityWindow(
                weekday=r.weekday, start_time=r.start_time, end_time=r.end_time, slot_minutes=appointment_minutes
            )
            for r in ordered
        ],
    )


@router.get("/availability", response_model=AvailabilityOut)
def get_availability(current_user: User = Depends(require_doctor), db: Session = Depends(get_db)):
    """The doctor's weekly windows (clinic time)."""
    minutes, gap = scheduling.doctor_settings(db, current_user.id)
    return availability_out(scheduling.windows_of(db, [current_user.id])[current_user.id], minutes, gap)


@router.put("/availability", response_model=AvailabilityOut)
def set_availability(
    payload: AvailabilityIn, current_user: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Replace the weekly windows. Appointments already booked stay as they are."""
    windows = [scheduling.WindowInput(w.weekday, w.start_time, w.end_time, w.slot_minutes) for w in payload.windows]
    rows = scheduling.save_windows(db, current_user.id, windows, payload.appointment_minutes, payload.gap_minutes)
    minutes, gap = scheduling.doctor_settings(db, current_user.id)
    return availability_out(rows, minutes, gap)
