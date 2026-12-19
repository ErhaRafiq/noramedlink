"""Menstrual cycle tracking (female patients only).

Every patient route takes identity from the token and answers 403 to anyone who is not a female patient (the
overview answers {available: false} instead, so the page can hide the tile). There is no admin route. A doctor
gets one summary route: it needs an active access grant AND the patient's sharing switch, and each view is audited.
Nothing here is sent to an AI model or any outside service. The rules live in services/cycle_rules.py and the data
handling in services/cycle_tracker.py.
"""

from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from database import get_db
from dependencies import require_doctor, require_patient
from models import User
from pagination import Page, PageParams, page_params, paginate
from schemas import (
    CycleCalendarOut,
    CycleDayLogIn,
    CycleDayLogOut,
    CycleDoctorSummaryOut,
    CycleInsightsOut,
    CycleLateChoiceIn,
    CycleOverviewOut,
    CyclePeriodIn,
    CyclePeriodOut,
    CycleSettingsIn,
    MessageOut,
)
from services import cycle_tracker
from services.dashboard_access import patient_with_active_grant

router = APIRouter(tags=["cycle"])


def female_patient(current_user: User = Depends(require_patient)) -> User:
    cycle_tracker.require_available(current_user)
    return current_user


@router.get("/patient/cycle/overview", response_model=CycleOverviewOut)
def overview(current_user: User = Depends(require_patient), db: Session = Depends(get_db)):
    return cycle_tracker.overview(db, current_user)


@router.put("/patient/cycle/settings", response_model=CycleOverviewOut)
def save_settings(payload: CycleSettingsIn, user: User = Depends(female_patient), db: Session = Depends(get_db)):
    cycle_tracker.save_settings(
        db,
        user,
        payload.usual_cycle_length,
        payload.usual_period_length,
        payload.last_period_start,
        payload.share_with_doctors,
        goal=payload.goal,
        discreet=payload.discreet,
    )
    db.commit()
    return cycle_tracker.overview(db, user)


@router.post("/patient/cycle/periods/start", response_model=CycleOverviewOut)
def start_period(user: User = Depends(female_patient), db: Session = Depends(get_db)):
    cycle_tracker.start_today(db, user)
    db.commit()
    return cycle_tracker.overview(db, user)


@router.post("/patient/cycle/periods/end", response_model=CycleOverviewOut)
def end_period(user: User = Depends(female_patient), db: Session = Depends(get_db)):
    cycle_tracker.end_today(db, user)
    db.commit()
    return cycle_tracker.overview(db, user)


@router.get("/patient/cycle/periods", response_model=Page[CyclePeriodOut])
def list_periods(
    params: PageParams = Depends(page_params), user: User = Depends(female_patient), db: Session = Depends(get_db)
):
    return paginate(cycle_tracker.periods_query(db, user), params, cycle_tracker.period_out)


@router.post("/patient/cycle/periods", response_model=CyclePeriodOut, status_code=status.HTTP_201_CREATED)
def add_period(payload: CyclePeriodIn, user: User = Depends(female_patient), db: Session = Depends(get_db)):
    row = cycle_tracker.add_period(db, user, payload.start_date, payload.end_date, payload.gap_flag)
    db.commit()
    return cycle_tracker.period_out(row)


@router.patch("/patient/cycle/periods/{period_id}", response_model=CyclePeriodOut)
def update_period(
    period_id: int, payload: CyclePeriodIn, user: User = Depends(female_patient), db: Session = Depends(get_db)
):
    row = cycle_tracker.update_period(db, user, period_id, payload.start_date, payload.end_date, payload.gap_flag)
    db.commit()
    return cycle_tracker.period_out(row)


@router.delete("/patient/cycle/periods/{period_id}", response_model=MessageOut)
def delete_period(period_id: int, user: User = Depends(female_patient), db: Session = Depends(get_db)):
    cycle_tracker.delete_period(db, user, period_id)
    db.commit()
    return MessageOut(message="Period removed.")


@router.get("/patient/cycle/calendar", response_model=CycleCalendarOut)
def calendar_month(
    month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    user: User = Depends(female_patient),
    db: Session = Depends(get_db),
):
    return cycle_tracker.calendar_month(db, user, month)


@router.get("/patient/cycle/logs/{log_date}", response_model=CycleDayLogOut | None)
def get_log(log_date: date, user: User = Depends(female_patient), db: Session = Depends(get_db)):
    row = cycle_tracker.get_log(db, user, log_date)
    return cycle_tracker.log_out(row) if row else None


@router.put("/patient/cycle/logs/{log_date}", response_model=CycleDayLogOut | None)
def save_log(
    log_date: date, payload: CycleDayLogIn, user: User = Depends(female_patient), db: Session = Depends(get_db)
):
    extras = {key: getattr(payload, key) for key in cycle_tracker.EXTRA_KEYS}
    row = cycle_tracker.save_log(
        db, user, log_date, payload.flow, payload.symptoms, payload.moods, payload.temperature_c, payload.note, extras
    )
    db.commit()
    return cycle_tracker.log_out(row) if row else None


@router.post("/patient/cycle/late-choice", response_model=CycleOverviewOut)
def late_choice(payload: CycleLateChoiceIn, user: User = Depends(female_patient), db: Session = Depends(get_db)):
    cycle_tracker.late_choice(db, user, payload.choice)
    db.commit()
    return cycle_tracker.overview(db, user)


@router.get("/patient/cycle/insights", response_model=CycleInsightsOut)
def insights(user: User = Depends(female_patient), db: Session = Depends(get_db)):
    return cycle_tracker.insights(db, user)


@router.delete("/patient/cycle/data", response_model=MessageOut)
def delete_all(user: User = Depends(female_patient), db: Session = Depends(get_db)):
    cycle_tracker.delete_all(db, user)
    db.commit()
    return MessageOut(message="All your cycle tracking data was erased.")


@router.get("/doctor/patients/{patient_id}/cycle-summary", response_model=CycleDoctorSummaryOut)
def doctor_summary(patient_id: int, doctor: User = Depends(require_doctor), db: Session = Depends(get_db)):
    patient = patient_with_active_grant(db, doctor, patient_id)  # 403 without an active one-time-code grant
    summary = cycle_tracker.doctor_summary(db, doctor, patient)
    db.commit()
    return summary
