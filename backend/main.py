import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy.exc import OperationalError, SQLAlchemyError

from config import settings
from database import check_database_connection, ensure_runtime_dirs, run_migrations
from logging_config import configure_logging
from rate_limit import limiter, rate_limit_exceeded_handler
from routers import (
    account,
    account_email,
    admin,
    admin_pmdc,
    appointments,
    audit,
    auth,
    avatars,
    body_measurements,
    clinic_location,
    clinical_summary,
    consultations,
    cycle,
    dashboard_access,
    diagnoses,
    doctor,
    emergency,
    files,
    gamification,
    health_record,
    help_chat,
    home_visits,
    medications,
    medicine_reminders,
    mscie,
    nlp,
    notifications,
    patient_insights,
    payments,
    pregnancy,
    profile,
    report_explain,
    reports,
    symptoms,
    vitals,
    vitals_tracker,
)
from services import cycle_reminders, email_outbox, image_reading, push, vitals_reminders
from services.home_visits import worker as home_visit_worker
from services.icse import ai_jobs

configure_logging()
log = logging.getLogger("nora.startup")


MODELS = {"state": "loading"}  # "loading" until the warm-up below ends; shown by /health


def _warm_up_models() -> None:
    """Loads the OCR models (and BioBERT when on) once at startup. Without this the first photo or scan after a
    restart waits for them to load, which can take a minute or two and looks like a failed upload."""
    try:
        from services import local_ocr

        local_ocr._engine()
        if settings.biobert_enabled:
            from services import biobert_service

            biobert_service._load_pipeline()
    except Exception as exc:  # a missing model is reported when a report needs it, not at startup
        log.warning("Model warm-up skipped: %s", type(exc).__name__)
    finally:
        MODELS["state"] = "ready"


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_runtime_dirs()
    # Schema changes go through Alembic migrations (backend/migrations), not create_all.
    run_migrations()
    stop = asyncio.Event()
    worker = asyncio.create_task(email_outbox.run_worker(stop))  # sends the queued appointment emails and reminders
    pushes = asyncio.create_task(push.run_worker(stop))  # taps the phone app on the shoulder for new notifications
    visits = asyncio.create_task(home_visit_worker.run(stop))  # ends home visit offers nobody answered in time
    cycles = asyncio.create_task(cycle_reminders.run(stop))  # 9:00 local cycle reminders, neutral wording
    vitals_tasks = asyncio.create_task(vitals_reminders.run(stop))  # 9:00 local health tracker reminders
    summaries = asyncio.create_task(
        ai_jobs.run_worker(stop)
    )  # writes the AI paragraph of a summary (only with MEDGEMMA_ENABLED=1)
    pictures = asyncio.create_task(
        image_reading.run_worker(stop)
    )  # reads X-rays and hard-to-read photos with MedGemma (only with MEDGEMMA_ENABLED=1)
    warm = asyncio.create_task(asyncio.to_thread(_warm_up_models))  # local models: not a paid or outside service
    try:
        yield
    finally:
        stop.set()
        worker.cancel()
        visits.cancel()
        cycles.cancel()
        vitals_tasks.cancel()
        pushes.cancel()
        summaries.cancel()
        pictures.cancel()
        if warm:
            warm.cancel()


app = FastAPI(
    title="Nora MedLink API",
    description="FastAPI backend for Nora MedLink authentication, OCR, summaries, and patient documents.",
    version="0.3.0",
    lifespan=lifespan,
)

allowed_origins = {
    settings.frontend_origin,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(allowed_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def refuse_nul_characters(request, call_next):
    """A NUL character (U+0000) cannot be stored in PostgreSQL text; left alone it surfaces as a 500 from whichever
    field it was typed into. It is never real input, so it is refused once here, with a clear 400, for every route."""
    refused = JSONResponse(status_code=400, content={"detail": "The request contains a character that is not allowed."})
    if "%00" in request.url.query:
        return refused
    if "json" in request.headers.get("content-type", "").lower():
        body = await request.body()
        if b"\\u0000" in body or b"\x00" in body:
            return refused
    return await call_next(request)


# Rate limits: per-route limits are set with @limiter.limit in the routers; every other
# route gets the default limit through the middleware. See rate_limit.py.
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

# Uploaded files are not served publicly; see routers/files.py (GET /files/...).

app.include_router(auth.router)
app.include_router(auth.router, prefix="/api")
app.include_router(account_email.router)
app.include_router(account.router)
app.include_router(avatars.router)
app.include_router(clinic_location.router)
app.include_router(admin.router)
app.include_router(admin_pmdc.router)
app.include_router(patient_insights.router)
app.include_router(reports.router)
app.include_router(help_chat.router)
app.include_router(report_explain.router)
app.include_router(doctor.router)
app.include_router(clinical_summary.router)
app.include_router(consultations.router)
app.include_router(consultations.icd_router)
app.include_router(diagnoses.doctor_router)
app.include_router(diagnoses.patient_router)
app.include_router(gamification.router)
app.include_router(mscie.router)
app.include_router(nlp.router)
app.include_router(appointments.router)
app.include_router(payments.router)
app.include_router(profile.router)
app.include_router(health_record.router)
app.include_router(body_measurements.router)
app.include_router(pregnancy.router)
app.include_router(audit.router)
app.include_router(symptoms.router)
app.include_router(notifications.router)
app.include_router(vitals.router)
app.include_router(medications.router)
app.include_router(medicine_reminders.router)
app.include_router(dashboard_access.router)
app.include_router(emergency.router)
app.include_router(home_visits.router)
app.include_router(cycle.router)
app.include_router(vitals_tracker.router)
app.include_router(files.router)


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request, exc: SQLAlchemyError):
    status_code = 503 if isinstance(exc, OperationalError) else 500
    return JSONResponse(
        status_code=status_code,
        content={
            "detail": "Database operation failed. Check PostgreSQL connectivity, migrations, and foreign key data.",
        },
    )


@app.get("/health")
@limiter.exempt
def health_check():
    return {"status": "ok", "service": "Nora MedLink API", "models": MODELS["state"]}


@app.get("/health/database")
@limiter.exempt
def database_health_check():
    try:
        return check_database_connection()
    except SQLAlchemyError as exc:
        return JSONResponse(
            status_code=503,
            content={
                "status": "error",
                "database": "postgresql",
                "connection": "failed",
                "detail": f"Database connection failed: {exc.__class__.__name__}. Verify PostgreSQL is running, credentials are valid, and migrations are applied.",
            },
        )
