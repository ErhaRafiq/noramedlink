"""Visit streaks and scores. Thin: identity and ownership, then services/gamification."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor, require_patient
from models import Appointment, User
from services.gamification import service

router = APIRouter(tags=["gamification"])


class LeaderboardSetting(BaseModel):
    show: bool


@router.get("/patient/gamification", response_model=dict[str, Any])
def patient_summary(patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    return service.patient_summary(db, patient)


@router.post("/patient/appointments/{appointment_id}/check-in", response_model=dict[str, Any])
def check_in(appointment_id: int, patient: User = Depends(require_patient), db: Session = Depends(get_db)):
    appointment = db.get(Appointment, appointment_id)
    if appointment is None or appointment.user_id != patient.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found.")
    out = service.check_in(db, patient, appointment)
    db.commit()
    return out


@router.get("/doctor/gamification", response_model=dict[str, Any])
def doctor_summary(doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    return service.doctor_summary(db, doctor)


@router.post("/doctor/appointments/{appointment_id}/start-visit", response_model=dict[str, Any])
def start_visit(appointment_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    out = service.start_visit(db, doctor, appointment_id)
    db.commit()
    return out


@router.post("/doctor/appointments/{appointment_id}/complete-visit", response_model=dict[str, Any])
def complete_visit(appointment_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    out = service.complete_visit(db, doctor, appointment_id)
    db.commit()
    return out


@router.put("/doctor/gamification/leaderboard", response_model=dict[str, Any])
def leaderboard_setting(
    payload: LeaderboardSetting, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)
):
    profile = service.doctor_profile(db, doctor)
    if profile is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "No doctor profile.")
    profile.show_on_leaderboard = payload.show
    db.commit()
    return {"show": profile.show_on_leaderboard}
