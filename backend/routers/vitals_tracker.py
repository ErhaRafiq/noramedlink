"""Health tracker: blood pressure, blood sugar, weight and BMI (patients).

Every patient route takes identity from the token. There is no admin route. A doctor gets one summary route: it
needs an active access grant AND the patient's sharing switch (on by default), and each view is audited. Nothing
here is sent to an AI model or any outside service. The rules live in services/vitals_rules.py and the data
handling in services/vitals_tracker.py. Weight and height are entered where they always were (body measurements).
"""

from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor, require_patient
from models import User
from pagination import Page, PageParams, page_params, paginate
from schemas import (
    MessageOut,
    VitalReadingIn,
    VitalReadingOut,
    VitalsDoctorSummaryOut,
    VitalsOverviewOut,
    VitalsSettingsIn,
    VitalsTrendOut,
)
from services import vitals_tracker
from services.dashboard_access import patient_with_active_grant

router = APIRouter(tags=["vitals-tracker"])


@router.get("/patient/vitals-tracker/overview", response_model=VitalsOverviewOut)
def overview(user: User = Depends(require_patient), db: Session = Depends(get_db)):
    return vitals_tracker.overview(db, user)


@router.get("/patient/vitals-tracker/trend", response_model=VitalsTrendOut)
def trend(
    kind: Literal["bp", "sugar", "weight"] = Query(),
    days: int = Query(default=30),
    user: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    return vitals_tracker.trend(db, user, kind, days)


@router.put("/patient/vitals-tracker/settings", response_model=VitalsOverviewOut)
def save_settings(payload: VitalsSettingsIn, user: User = Depends(require_patient), db: Session = Depends(get_db)):
    vitals_tracker.save_settings(
        db, user, payload.share_with_doctors, payload.remind_bp, payload.remind_sugar, payload.remind_weight
    )
    db.commit()
    return vitals_tracker.overview(db, user)


@router.get("/patient/vitals-tracker/readings", response_model=Page[VitalReadingOut])
def list_readings(
    kind: Literal["bp", "sugar"] | None = Query(default=None),
    params: PageParams = Depends(page_params),
    user: User = Depends(require_patient),
    db: Session = Depends(get_db),
):
    return paginate(vitals_tracker.readings_query(db, user.id, kind), params, vitals_tracker.row_out)


@router.post("/patient/vitals-tracker/readings", response_model=VitalReadingOut, status_code=status.HTTP_201_CREATED)
def add_reading(payload: VitalReadingIn, user: User = Depends(require_patient), db: Session = Depends(get_db)):
    row = vitals_tracker.add_reading(db, user, payload.model_dump())
    db.commit()
    return vitals_tracker.row_out(row)


@router.patch("/patient/vitals-tracker/readings/{row_id}", response_model=VitalReadingOut)
def change_reading(
    row_id: int, payload: VitalReadingIn, user: User = Depends(require_patient), db: Session = Depends(get_db)
):
    row = vitals_tracker.update_reading(db, user, row_id, payload.model_dump())
    db.commit()
    return vitals_tracker.row_out(row)


@router.delete("/patient/vitals-tracker/readings/{row_id}", response_model=MessageOut)
def remove_reading(row_id: int, user: User = Depends(require_patient), db: Session = Depends(get_db)):
    vitals_tracker.delete_reading(db, user, row_id)
    db.commit()
    return MessageOut(message="Reading removed.")


@router.delete("/patient/vitals-tracker/data", response_model=MessageOut)
def delete_all(user: User = Depends(require_patient), db: Session = Depends(get_db)):
    vitals_tracker.delete_all(db, user)
    db.commit()
    return MessageOut(message="All your blood pressure and sugar data was erased.")


@router.get("/doctor/patients/{patient_id}/vitals-summary", response_model=VitalsDoctorSummaryOut)
def doctor_summary(patient_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    patient = patient_with_active_grant(db, doctor, patient_id)  # 403 without an active one-time-code grant
    summary = vitals_tracker.doctor_summary(db, doctor, patient)
    db.commit()
    return summary
