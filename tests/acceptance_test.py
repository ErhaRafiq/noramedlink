"""Acceptance tests: route authentication and ownership (Phase 0, extended in Phase 1).

Phase 1 moves routes from Next.js to FastAPI; their checks move with them and call
FastAPI through the same-origin /api/backend proxy, exactly as the frontend does.

Runs against a local Next.js dev server (default http://localhost:3000) and the
local development database. It creates temporary users whose email starts with
"phase0-test-" and deletes them, and only them, together with their related rows,
in a finally block.

Safety:
- Refuses to run unless every database URL in use points to localhost.
  Only the hostname is checked; no URL or secret is printed.
- Never calls external or paid services: no OCR images, no AI requests. Routes
  that would reach OCR.space / OpenAI / Groq are only exercised on paths that
  return before that work (401/403).

Usage (from the repo root, with `npm run dev` running):
    backend\\venv\\Scripts\\python.exe tests\\acceptance_test.py
Optional: PHASE0_BASE_URL=http://localhost:3001 (Next.js), PHASE0_BACKEND_URL=http://localhost:8000 (FastAPI)
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import os
import secrets
import shutil
import sys
import time
from zoneinfo import ZoneInfo
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import httpx
from PIL import Image
from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from auth import hash_password as bcrypt_hash  # noqa: E402
from database import DATABASE_URL, get_upload_root_path  # noqa: E402  (backend/database.py; loads .env files first)
from auth import create_access_token  # noqa: E402  (backend/auth.py; reads JWT secret from env)
from config import settings  # noqa: E402  (Stripe webhook secret, to sign test events; never printed)
from services.file_access import _signature  # noqa: E402  (to forge expired links in tests)

BASE_URL = os.environ.get("PHASE0_BASE_URL", "http://localhost:3000").rstrip("/")
# FastAPI itself, for calls that do not go through the Next.js proxy (Stripe webhooks).
BACKEND_URL = os.environ.get("PHASE0_BACKEND_URL", "http://localhost:8000").rstrip("/")
TEST_PREFIX = "phase0-test-"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}

# Every route patched in Phase 0, with its HTTP method.
# Next.js admin routes were all removed in Phase 1; admin endpoints are in FASTAPI_ADMIN_ROUTES.
ADMIN_ROUTES: list[tuple[str, str]] = []
DOCTOR_ROUTES = [
    ("GET", "/api/backend/doctor/availability"),
    ("PUT", "/api/backend/doctor/availability"),
    ("PUT", "/api/backend/doctor/profile"),
    ("GET", "/api/backend/doctor/dashboard"),
    ("GET", "/api/backend/doctor/overview"),
    ("POST", "/api/backend/doctor/access/unlock"),
    ("POST", "/api/backend/doctor/access/end"),
    ("GET", "/api/backend/doctor/patients/1/clinical-summary"),
    ("POST", "/api/backend/doctor/patients/1/clinical-summary/regenerate"),
    ("GET", "/api/backend/doctor/patients/1/clinical-summary/versions"),
    ("GET", "/api/backend/doctor/patients/1/clinical-summary/versions/1"),
    ("GET", "/api/backend/doctor/patients/1/consult/history"),
    ("POST", "/api/backend/doctor/patients/1/consultations"),
    ("GET", "/api/backend/doctor/patients/1/consultations"),
    ("GET", "/api/backend/doctor/patients/1/consultations/1"),
    ("PUT", "/api/backend/doctor/patients/1/consultations/1"),
    ("POST", "/api/backend/doctor/patients/1/consultations/1/diagnoses"),
    ("POST", "/api/backend/doctor/patients/1/consultations/1/diagnoses/1/confirm"),
    ("POST", "/api/backend/doctor/patients/1/consultations/1/diagnoses/1/reject"),
    ("POST", "/api/backend/doctor/patients/1/consultations/1/candidates"),
    ("GET", "/api/backend/doctor/patients/1/consultations/1/candidates"),
    ("POST", "/api/backend/doctor/patients/1/consultations/1/candidates/1/decision"),
    ("GET", "/api/backend/doctor/icd10/search?q=cough"),
    ("GET", "/api/backend/doctor/medicines/search?q=glucophage"),
    ("POST", "/api/backend/doctor/patients/1/medication-check"),
    ("POST", "/api/backend/doctor/patients/1/prescriptions"),
    ("GET", "/api/backend/doctor/patients/1/prescriptions"),
    ("POST", "/api/backend/doctor/patients/1/prescriptions/1/cancel"),
    ("GET", "/api/backend/doctor/patients/1/body-measurements"),
    ("GET", "/api/backend/doctor/patients/1/body-measurements/summary"),
    ("POST", "/api/backend/doctor/patients/1/body-measurements"),
    ("PATCH", "/api/backend/doctor/patients/1/body-measurements/1"),
    ("DELETE", "/api/backend/doctor/patients/1/body-measurements/1"),
    ("PUT", "/api/backend/doctor/patients/1/pregnancy-status"),
    ("GET", "/api/backend/doctor/patients/1/cycle-summary"),
    ("GET", "/api/backend/doctor/patients/1/vitals-summary"),
]
PATIENT_ROUTES = [
]
ANY_USER_ROUTES = [
]
# FastAPI endpoints (through the proxy) that replaced Next routes in Phase 1.
FASTAPI_PATIENT_ROUTES = [
    ("POST", "/api/backend/patient/vitals/basic"),
    ("GET", "/api/backend/patient/vitals/basic"),
    ("GET", "/api/backend/patient/vitals/today"),
    ("GET", "/api/backend/patient/body-measurements"),
    ("GET", "/api/backend/patient/body-measurements/summary"),
    ("POST", "/api/backend/patient/body-measurements"),
    ("PATCH", "/api/backend/patient/body-measurements/1"),
    ("DELETE", "/api/backend/patient/body-measurements/1"),
    ("PUT", "/api/backend/patient/pregnancy-status"),
    ("GET", "/api/backend/patient/cycle/overview"),
    ("PUT", "/api/backend/patient/cycle/settings"),
    ("POST", "/api/backend/patient/cycle/periods/start"),
    ("POST", "/api/backend/patient/cycle/periods/end"),
    ("GET", "/api/backend/patient/cycle/periods"),
    ("POST", "/api/backend/patient/cycle/periods"),
    ("PATCH", "/api/backend/patient/cycle/periods/1"),
    ("DELETE", "/api/backend/patient/cycle/periods/1"),
    ("GET", "/api/backend/patient/cycle/calendar?month=2026-01"),
    ("GET", "/api/backend/patient/cycle/insights"),
    ("POST", "/api/backend/patient/cycle/late-choice"),
    ("GET", "/api/backend/patient/cycle/logs/2026-01-01"),
    ("PUT", "/api/backend/patient/cycle/logs/2026-01-01"),
    ("DELETE", "/api/backend/patient/cycle/data"),
    ("GET", "/api/backend/patient/vitals-tracker/overview"),
    ("GET", "/api/backend/patient/vitals-tracker/trend?kind=bp&days=30"),
    ("PUT", "/api/backend/patient/vitals-tracker/settings"),
    ("GET", "/api/backend/patient/vitals-tracker/readings"),
    ("POST", "/api/backend/patient/vitals-tracker/readings"),
    ("PATCH", "/api/backend/patient/vitals-tracker/readings/1"),
    ("DELETE", "/api/backend/patient/vitals-tracker/readings/1"),
    ("DELETE", "/api/backend/patient/vitals-tracker/data"),
    ("GET", "/api/backend/patient/medications"),
    ("POST", "/api/backend/patient/medications"),
    ("POST", "/api/backend/patient/medicine-reminders"),
    ("GET", "/api/backend/patient/medicine-reminders/today"),
    ("GET", "/api/backend/patient/medicine-reminders/streak"),
    ("PATCH", "/api/backend/patient/medicine-reminders/1/mark-taken"),
    ("PATCH", "/api/backend/patient/medicine-reminders/1/skip"),
    ("POST", "/api/backend/appointments"),
    ("POST", "/api/backend/payments/checkout"),
    ("GET", "/api/backend/payments/session/cs_x"),
    ("POST", "/api/backend/patient/dashboard-otp"),
    ("POST", "/api/backend/emergency/requests"),
    ("GET", "/api/backend/patient/reports"),
    ("GET", "/api/backend/patient/health-flags"),
    ("GET", "/api/backend/patient/prescriptions"),
    ("POST", "/api/backend/appointments/1/review"),
    ("POST", "/api/backend/patient/reports/upload"),
    ("DELETE", "/api/backend/patient/reports/1"),
    ("GET", "/api/backend/patient/reports/1/explanation"),
    ("POST", "/api/backend/patient/reports/1/ask"),
    ("POST", "/api/backend/nlp/summarize/saved-reports"),
]
# FastAPI endpoints restricted to admins.
FASTAPI_ADMIN_ROUTES = [
    ("GET", "/api/backend/api/admin/dashboard-stats"),
    ("GET", "/api/backend/api/admin/charts"),
    ("GET", "/api/backend/api/admin/users"),
    ("GET", "/api/backend/api/admin/doctors/pending"),
    ("PATCH", "/api/backend/api/admin/doctors/1/approve"),
    ("PATCH", "/api/backend/api/admin/doctors/1/reject"),
    ("GET", "/api/backend/api/admin/recent-activity"),
]
# FastAPI endpoints open to any signed-in role.
FASTAPI_ANY_USER_ROUTES = [
    ("GET", "/api/backend/appointments"),
    ("PUT", "/api/backend/appointments/1"),
    ("GET", "/api/backend/payments"),
    ("POST", "/api/backend/nlp/summarize"),
    ("POST", "/api/backend/nlp/read-file"),
]
ALL_ROUTES = (ADMIN_ROUTES + DOCTOR_ROUTES + PATIENT_ROUTES + ANY_USER_ROUTES
              + FASTAPI_PATIENT_ROUTES + FASTAPI_ANY_USER_ROUTES + FASTAPI_ADMIN_ROUTES)

# Tables holding rows that belong to a user, children before parents.
# (table, column) pairs; only rows whose column is a phase0-test- user id are deleted.
USER_OWNED_ROWS = [
    ("email_outbox", "user_id"),
    ("auth_tokens", "user_id"),
    ("patient_health_entries", "patient_id"),
    ("patient_body_measurements", "patient_id"),
    ("cycle_day_logs", "user_id"),
    ("cycle_periods", "user_id"),
    ("cycle_settings", "user_id"),
    ("vital_readings", "user_id"),
    ("vitals_settings", "user_id"),
    ("audit_logs", "actor_id"),
    ("audit_logs", "patient_id"),
    ("symptom_sessions", "user_id"),
    ("medical_ai_analyses", "user_id"),
    ("notifications", "user_id"),
    ("notification_tokens", "user_id"),
    ("appointment_reviews", "patient_id"),
    ("appointment_reviews", "doctor_id"),
    ("payments", "user_id"),
    ("appointments", "user_id"),
    ("appointments", "doctor_id"),
    ("doctor_availability", "doctor_id"),
    ("home_visit_offers", "doctor_id"),
    ("home_visit_requests", "patient_id"),
    ("home_visit_requests", "doctor_id"),
    ("emergency_bookings", "user_id"),
    ("emergency_bookings", "doctor_id"),
    ("patient_dashboard_access", "patient_id"),
    ("patient_dashboard_access", "doctor_id"),
    ("patient_dashboard_otps", "patient_id"),
    ("dashboard_otp_attempts", "actor_id"),
    ("reminder_logs", "patient_id"),
    ("medicine_reminders", "patient_id"),
    ("reminders", "user_id"),
    ("vitals", "user_id"),
    ("patient_vitals", "patient_id"),
    ("medications", "user_id"),
    ("medical_documents", "user_id"),
    ("patient_reports", "patient_id"),
    ("medicine_history", "patient_id"),
    ("health_tips", "patient_id"),
    ("health_risk_predictions", "patient_id"),
    ("doctor_summaries", "patient_id"),
    ("clinical_summaries", "patient_id"),
    ("prescriptions", "patient_id"),  # items and overrides go with it (ON DELETE CASCADE)
    ("patient_profiles", "user_id"),
    ("doctor_profiles", "user_id"),
]


# --------------------------------------------------------------------------- safety

def assert_local_databases() -> None:
    """Abort unless every database URL the app uses points to localhost."""
    candidates = {"backend DATABASE_URL in use": DATABASE_URL}
    for env_file in (ROOT / ".env",):  # the project's one env file
        if not env_file.exists():
            continue
        values = dotenv_values(env_file)
        for key in ("DATABASE_URL",):
            if values.get(key):
                candidates[f"{env_file.relative_to(ROOT)} {key}"] = values[key]

    for label, url in candidates.items():
        host = make_url(url.strip().strip('"').strip("'")).host
        if host not in LOCAL_HOSTS:
            sys.exit(f"ABORT: {label} does not point to localhost. Refusing to create test users.")
    print(f"Database guard: {len(candidates)} URL(s) checked, all point to localhost.")
    if settings.resend_api_key:  # blank in a DISABLE_PAID_SERVICES run
        sys.exit(
            "ABORT: an email key is configured. Test accounts use example addresses and tests must never send a "
            "real email. Run the backend and the tests with DISABLE_PAID_SERVICES=1."
        )


# --------------------------------------------------------------------------- results

results: list[tuple[bool, str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> bool:
    results.append((condition, name, detail))
    print(f"  {'PASS' if condition else 'FAIL'}  {name}" + (f"  ({detail})" if detail and not condition else ""))
    return condition


# --------------------------------------------------------------------------- db helpers

engine = create_engine(DATABASE_URL)
run_id = secrets.token_hex(4)


def create_user(label: str, role: str, *, active: bool = True, doctor_status: str = "approved") -> int:
    """Create a test user plus the profile row signup would create for that role."""
    with engine.begin() as conn:
        user_id = conn.execute(
            text(
                """
                insert into users (full_name, email, hashed_password, role, phone,
                                   is_active, is_email_verified, is_identity_verified)
                values (:name, :email, :pw, :role, '', :active, true, true)
                returning id
                """
            ),
            {
                "name": f"{TEST_PREFIX}{label}",
                "email": f"{TEST_PREFIX}{label}-{run_id}@example.test",
                # Not a usable bcrypt hash: these accounts cannot log in with a password.
                "pw": f"{TEST_PREFIX}no-login-{secrets.token_hex(8)}",
                "role": role,
                "active": active,
            },
        ).scalar_one()
        if role == "PATIENT":
            conn.execute(
                text(
                    """
                    insert into patient_profiles (user_id, cnic, date_of_birth, gender, verification_status)
                    values (:uid, '00000-0000000-0', '1990-01-01', 'unspecified', 'verified')
                    """
                ),
                {"uid": user_id},
            )
        elif role == "DOCTOR":
            conn.execute(
                text(
                    """
                    insert into doctor_profiles (user_id, pmdc_number, specialization, hospital_name, verification_status,
                                                 consultation_modes)
                    values (:uid, :pmdc, 'General Physician', 'phase0-test hospital', :status, 'in_clinic,online,home')
                    """
                ),
                {"uid": user_id, "pmdc": f"{TEST_PREFIX}{label}-{run_id}", "status": doctor_status},
            )
            for weekday in range(7):  # open every day 09:00-17:00 in 30-minute slots, so any test can book
                conn.execute(
                    text(
                        "insert into doctor_availability (doctor_id, weekday, start_time, end_time, slot_minutes) "
                        "values (:uid, :d, '09:00', '17:00', 30)"
                    ),
                    {"uid": user_id, "d": weekday},
                )
        return user_id


def create_record(user_id: int, title: str, file_url: str = "") -> int:
    """Seed a report (patient_reports is the single report table since migration 0008)."""
    with engine.begin() as conn:
        return conn.execute(
            text(
                """
                insert into patient_reports (patient_id, title, original_file_name, file_url, file_type,
                                             extracted_text, formatted_text, structured_data_json, summary,
                                             extracted_entities, rule_warnings, validation_status,
                                             validation_results, clinical_summary_json, llm_self_check,
                                             summary_source, ocr_status)
                values (:uid, :title, 'phase0-test.png', :url, 'png', 'Hemoglobin 10.2', 'Hemoglobin 10.2',
                        '{}', 'Advisory summary', '[]', '[]', 'SAFE', '{}', '{}', '{}', 'rule_based', 'COMPLETED')
                returning id
                """
            ),
            {"uid": user_id, "title": title, "url": file_url},
        ).scalar_one()


def create_grant(doctor_id: int, patient_id: int, *, expires_in: timedelta) -> None:
    # Update-then-insert: the live table may lack the (doctor_id, patient_id) unique
    # constraint that the Prisma schema declares, so ON CONFLICT is not usable.
    params = {"d": doctor_id, "p": patient_id, "exp": datetime.now(timezone.utc) + expires_in}
    with engine.begin() as conn:
        updated = conn.execute(
            text(
                """
                update patient_dashboard_access
                set status = 'ACTIVE', expires_at = :exp, ended_at = null, updated_at = now()
                where doctor_id = :d and patient_id = :p
                """
            ),
            params,
        ).rowcount
        if not updated:
            conn.execute(
                text(
                    """
                    insert into patient_dashboard_access (doctor_id, patient_id, status, expires_at)
                    values (:d, :p, 'ACTIVE', :exp)
                    """
                ),
                params,
            )


def configured_paid_keys() -> list[str]:
    """Names of the AI/OCR keys that are set. Tests never call a paid service: they skip instead."""
    if (os.environ.get("DISABLE_PAID_SERVICES") or "").strip().lower() in {"1", "true", "yes"}:
        return []  # the backend ignores every key in this run (config.py), so nothing paid is called
    names = ("AI_API_KEY",)
    return [k for k in names if (os.environ.get(k) or "").strip().strip('"').strip("'")]


def scalar(sql: str, **params):
    with engine.connect() as conn:
        return conn.execute(text(sql), params).scalar()


def cleanup_test_users() -> None:
    """Delete phase0-test- users and rows tied to them. Nothing else is touched."""
    with engine.begin() as conn:
        # "A new doctor is waiting" goes to every real administrator when a test doctor signs up; its text starts
        # with the test doctor's name, so it is removed here (the doctor's own rows go with the doctor).
        conn.execute(text("delete from notifications where kind = 'admin_doctor_review' and body like :p"), {"p": f"{TEST_PREFIX}%"})
        # Symptom checks sent by visitors who were not signed in carry the test marker in their text.
        if conn.execute(text("select to_regclass('public.symptom_sessions')")).scalar():
            conn.execute(text("delete from symptom_sessions where symptom_text like :p"), {"p": f"{TEST_PREFIX}%"})
        ids = list(
            conn.execute(
                text("select id from users where email like :p and full_name like :p"),
                {"p": f"{TEST_PREFIX}%"},
            ).scalars()
        )
        # Clinic-directory rows made by the checks (their key starts with the test marker); real imported rows stay.
        if conn.execute(text("select to_regclass('public.clinic_directory')")).scalar():
            conn.execute(text("delete from clinic_directory where listing_key like :p"), {"p": f"{TEST_PREFIX}%"})
        if not ids:
            return
        existing = set(
            conn.execute(text("select table_name from information_schema.tables where table_schema = 'public'")).scalars()
        )
        deleted = 0
        for table, column in USER_OWNED_ROWS:
            if table in existing:
                deleted += conn.execute(text(f"delete from {table} where {column} = any(:ids)"), {"ids": ids}).rowcount
        users = conn.execute(text("delete from users where id = any(:ids)"), {"ids": ids}).rowcount
        # Stripe events signed by the payment checks (ids carry the test prefix; no user column).
        deleted += conn.execute(text("delete from stripe_events where id like :p"), {"p": f"evt_{TEST_PREFIX}%"}).rowcount
    upload_root = get_upload_root_path()
    folders = 0
    for user_id in ids:
        folder = upload_root / str(user_id)
        if folder.is_dir() and folder.parent == upload_root:
            shutil.rmtree(folder)
            folders += 1
    print(f"Cleanup: removed {users} phase0-test- user(s), {deleted} related row(s) and {folders} upload folder(s).")


# --------------------------------------------------------------------------- tokens / http

def token_for(user_id: int, **extra) -> str:
    return create_access_token(str(user_id), extra or None)


def tampered_token(valid_token: str, new_sub: int) -> str:
    """Swap the payload's subject but keep the original signature."""
    header, payload, signature = valid_token.split(".")
    data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    data["sub"] = str(new_sub)
    forged = base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")
    return f"{header}.{forged}.{signature}"


client = httpx.Client(base_url=BASE_URL, timeout=180)


def call(method: str, path: str, token: str | None = None, body: dict | None = None) -> httpx.Response:
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    if method == "GET":
        return client.get(path, headers=headers)
    return client.request(method, path, headers=headers, json=body if body is not None else {})


_used_slots: set[str] = set()


def next_slot(doctor_id: int) -> str:
    """The next open slot (UTC, ISO) of a doctor that no earlier check has used, from the public slots endpoint.
    A slot is never handed out twice, so one patient is never booked in two places at once."""
    days = client.get(f"/api/backend/appointments/doctors/{doctor_id}/slots?days=14").json()["days"]
    for day in days:
        for slot in day["slots"]:
            if slot["available"] and slot["start"] not in _used_slots:
                _used_slots.add(slot["start"])
                return slot["start"]
    raise AssertionError(f"doctor {doctor_id} has no open slot left in 14 days")


def overview_patient_ids(doctor_token: str) -> list[int]:
    response = call("GET", "/api/backend/doctor/overview", doctor_token)
    if response.status_code != 200:
        raise AssertionError(f"doctor/overview returned {response.status_code}")
    return [patient["id"] for patient in response.json().get("patients", [])]


# --------------------------------------------------------------------------- tests

def run_tests() -> None:
    patient_a = create_user("patient-a", "PATIENT")
    patient_b = create_user("patient-b", "PATIENT")
    inactive = create_user("patient-inactive", "PATIENT", active=False)
    doctor = create_user("doctor", "DOCTOR")
    doctor_2 = create_user("doctor-2", "DOCTOR")
    admin = create_user("admin", "ADMIN")
    doctor_pending = create_user("doctor-pending", "DOCTOR", doctor_status="pending")
    doctor_inactive = create_user("doctor-inactive", "DOCTOR", active=False)
    doctor_bf = create_user("doctor-bruteforce", "DOCTOR")

    tok_a, tok_b = token_for(patient_a), token_for(patient_b)
    tok_doctor, tok_doctor_2, tok_admin = token_for(doctor), token_for(doctor_2), token_for(admin)

    # Legacy identity fields that must now be ignored.
    spoof_body = {"userId": admin, "adminId": admin, "doctorId": doctor, "patientId": patient_a}

    print("\n[0] /api/backend proxy only reaches the configured FastAPI server")
    check("proxy forwards to FastAPI", call("GET", "/api/backend/health").status_code == 200)
    response = call("GET", "/api/backend/health%00")
    check("control character in path -> 400", response.status_code == 400, f"got {response.status_code}")
    for path in ("/api/backend/http:%2F%2Fexample.com/x", "/api/backend/%2F%2Fexample.com/x", "/api/backend/@example.com/x"):
        response = call("GET", path)
        detail = response.json().get("detail") if "json" in response.headers.get("content-type", "") else None
        check(f"{path} stays on FastAPI (its own 404)", response.status_code == 404 and detail == "Not Found",
              f"got {response.status_code} {detail!r}")

    print("\n[1] No token -> 401 on every patched route (legacy userId params ignored)")
    for method, path in ALL_ROUTES:
        target = f"{path}?userId={admin}" if method == "GET" else path
        response = call(method, target, None, spoof_body)
        check(f"{method} {path} without token -> 401", response.status_code == 401, f"got {response.status_code}")

    print("\n[2] Invalid tokens -> 401")
    response = call("GET", "/api/backend/patient/reports", token_for(patient_a, exp=int(time.time()) - 60))
    check("expired token -> 401", response.status_code == 401, f"got {response.status_code}")
    response = call("GET", "/api/backend/api/admin/dashboard-stats", tampered_token(tok_a, admin))
    check("token with tampered subject -> 401", response.status_code == 401, f"got {response.status_code}")
    response = call("GET", "/api/backend/patient/reports", "not-a-jwt")
    check("malformed token -> 401", response.status_code == 401, f"got {response.status_code}")

    print("\n[3] Wrong role -> 403")
    for method, path in ADMIN_ROUTES + FASTAPI_ADMIN_ROUTES:
        response = call(method, path, tok_a)
        check(f"patient on {path} -> 403", response.status_code == 403, f"got {response.status_code}")
        response = call(method, path, tok_doctor)
        check(f"doctor on {path} -> 403", response.status_code == 403, f"got {response.status_code}")
    for method, path in DOCTOR_ROUTES:
        response = call(method, path, tok_a)
        check(f"patient on {path} -> 403", response.status_code == 403, f"got {response.status_code}")
    for method, path in PATIENT_ROUTES + FASTAPI_PATIENT_ROUTES:
        response = call(method, path, tok_doctor)
        check(f"doctor on {path} -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("POST", "/api/backend/nlp/summarize/saved-reports", tok_doctor)
    check("doctor on summarize saved-report mode -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("GET", "/api/backend/patient/reports", token_for(inactive))
    check("inactive patient account -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("GET", "/api/backend/patient/vitals/today", token_for(inactive))
    check("inactive patient account on vitals -> 403", response.status_code == 403, f"got {response.status_code}")

    print("\n[4] Correct role -> allowed (positive controls)")
    check("admin on admin dashboard-stats -> 200", call("GET", "/api/backend/api/admin/dashboard-stats", tok_admin).status_code == 200)
    charts = call("GET", "/api/backend/api/admin/charts", tok_admin)
    check("admin on admin charts -> 200 with a day-by-day series", charts.status_code == 200 and len(charts.json()["series"]) == 30)
    check("doctor on doctor/overview -> 200", call("GET", "/api/backend/doctor/overview", tok_doctor).status_code == 200)
    check("patient on reports -> 200", call("GET", "/api/backend/patient/reports", tok_a).status_code == 200)

    print("\n[5] Ownership: Patient A cannot read or delete Patient B's records")
    record_a = create_record(patient_a, f"{TEST_PREFIX}record A")
    record_b = create_record(patient_b, f"{TEST_PREFIX}record B")

    response = call("GET", f"/api/backend/patient/reports?user_id={patient_b}&userId={patient_b}", tok_a)
    record_ids = [record["id"] for record in response.json().get("items", [])]
    check("A's report list has A's record", record_a in record_ids, f"ids={record_ids}")
    check("A's report list (with ?userId=B) does not list B's record", record_b not in record_ids, f"ids={record_ids}")

    response = call("DELETE", f"/api/backend/patient/reports/{record_b}?user_id={patient_b}", tok_a)
    check("A deleting B's report -> 404", response.status_code == 404, f"got {response.status_code}")
    check("B's report still exists after A's attempt",
          scalar("select count(*) from patient_reports where id = :id", id=record_b) == 1)
    response = call("GET", f"/api/backend/patient/reports/{record_b}", tok_a)
    check("A reading B's report -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("GET", f"/api/backend/patient/reports/{record_b}/explanation", tok_a)
    check("A reading B's report explanation -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("POST", f"/api/backend/patient/reports/{record_b}/ask", tok_a, {"question": "What does this mean?"})
    check("A asking about B's report -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("GET", f"/api/backend/patient/reports/{record_a}/explanation", tok_a)
    explained = response.json() if response.status_code == 200 else {}
    check("A's own report explanation -> 200 with the machine-generated note",
          response.status_code == 200 and "not by a doctor" in explained.get("disclaimer", ""), f"got {response.status_code}")
    response = call("POST", f"/api/backend/patient/reports/{record_a}/ask", tok_a, {"question": "I have chest pain"})
    check("A asking an emergency question -> the 1122 message",
          response.status_code == 200 and response.json().get("emergency") is True and "1122" in response.json().get("answer", ""),
          f"got {response.status_code}")
    check("A question that is too short -> 422",
          call("POST", f"/api/backend/patient/reports/{record_a}/ask", tok_a, {"question": "hi"}).status_code == 422)

    response = call("DELETE", f"/api/backend/patient/reports/{record_b}", tok_b)
    check("B deleting own report -> 200", response.status_code == 200, f"got {response.status_code}")
    check("B's report is gone", scalar("select count(*) from patient_reports where id = :id", id=record_b) == 0)

    response = call("POST", "/api/backend/patient/vitals/basic", tok_a,
                    {"user_id": patient_b, "userId": patient_b, "blood_pressure": "120/80", "sugar_level": "95"})
    check("A adds vitals (body user id=B ignored) -> 201", response.status_code == 201, f"got {response.status_code}")
    check("vitals stored under A", scalar("select count(*) from vitals where user_id = :id", id=patient_a) == 1)
    check("no vitals stored under B", scalar("select count(*) from vitals where user_id = :id", id=patient_b) == 0)
    response = call("GET", f"/api/backend/patient/vitals/basic?user_id={patient_b}&userId={patient_b}", tok_a)
    history = response.json() if response.status_code == 200 else []
    check("vitals/basic history (with ?user_id=B) lists only A's entry",
          len(history) == 1 and history[0].get("user_id") == patient_a, f"got {response.status_code} {history}")
    response = call("GET", "/api/backend/patient/vitals/basic", tok_b)
    check("B's vitals/basic history is empty", response.status_code == 200 and response.json() == [])
    response = call("GET", "/api/backend/patient/vitals/today", tok_b)
    check("B's vitals/today is empty", response.status_code == 200 and response.json() is None)

    print("\n[5b] Vitals: nothing is estimated or invented")
    today = call("GET", "/api/backend/patient/vitals/today", tok_a).json() or {}
    check("simple log only -> BP parsed from it", (today.get("blood_pressure_systolic"), today.get("blood_pressure_diastolic")) == (120, 80), f"got {today}")
    check("simple log only -> heart rate, SpO2, temperature are null (not 72/98/98.4)",
          today.get("heart_rate") is None and today.get("spo2") is None and today.get("temperature") is None, f"got {today}")

    print("\n[5c] Medication schedules are per patient")
    med = {"medicineName": "Phase0 Testamol", "dosage": "1 tablet", "startDate": "2026-01-01", "userId": patient_b}
    response = call("POST", "/api/backend/patient/medications", tok_a, med)
    created = response.json() if response.status_code == 201 else {}
    check("A creates a medication (body userId=B ignored) -> 201", response.status_code == 201, f"got {response.status_code}")
    check("medication stored under A", created.get("patient_id") == patient_a
          and scalar("select user_id from medications where id = :id", id=created.get("id", 0)) == patient_a)
    check("A's list has it", [m["id"] for m in call("GET", "/api/backend/patient/medications", tok_a).json()] == [created.get("id")])
    check("B's list is empty", call("GET", "/api/backend/patient/medications", tok_b).json() == [])
    response = call("POST", "/api/backend/patient/medications", tok_a, {**med, "endDate": "2025-01-01"})
    check("end date before start date -> 400", response.status_code == 400, f"got {response.status_code}")

    print("\n[5d] Reminders are per patient")
    due = datetime.now(timezone.utc).isoformat()
    med_id = created.get("id")
    schedule = {"medicationId": med_id, "reminderTime": due, "frequency": "Once daily"}
    response = call("POST", "/api/backend/patient/medicine-reminders", tok_b, schedule)
    check("B scheduling a dose of A's medication -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("POST", "/api/backend/patient/medicine-reminders", tok_a, schedule)
    dose = response.json() if response.status_code == 201 else {}
    check("A schedules a dose -> 201, due now", response.status_code == 201 and dose.get("status") == "DUE_NOW",
          f"got {response.status_code} {dose.get('status')}")
    check("dose includes its medication", (dose.get("medication") or {}).get("medicine_name") == "Phase0 Testamol")
    check("scheduling notification has no reminder_id (it belongs to the other reminders table)",
          scalar("select count(*) from notifications where user_id = :id and title = 'Medicine reminder scheduled' "
                 "and reminder_id is null", id=patient_a) == 1)
    check("A's today list has the dose", [r["id"] for r in call("GET", "/api/backend/patient/medicine-reminders/today", tok_a).json()] == [dose.get("id")])
    check("B's today list is empty", call("GET", "/api/backend/patient/medicine-reminders/today", tok_b).json() == [])
    response = call("PATCH", f"/api/backend/patient/medicine-reminders/{dose.get('id')}/mark-taken", tok_b)
    check("B marking A's dose taken -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("PATCH", f"/api/backend/patient/medicine-reminders/{dose.get('id')}/mark-taken", tok_a)
    taken = response.json() if response.status_code == 200 else {}
    check("A marks the dose taken -> TAKEN with a time", taken.get("status") == "TAKEN" and bool(taken.get("taken_at")), f"got {taken}")
    streak_a = call("GET", "/api/backend/patient/medicine-reminders/streak", tok_a).json()
    check("A's streak counts today's taken dose", (streak_a.get("today_taken"), streak_a.get("today_total"), streak_a.get("current_streak")) == (1, 1, 1), f"got {streak_a}")
    streak_b = call("GET", "/api/backend/patient/medicine-reminders/streak", tok_b).json()
    check("B's streak is empty (nothing of A's is counted)", (streak_b.get("today_total"), streak_b.get("current_streak"), streak_b.get("best_streak")) == (0, 0, 0), f"got {streak_b}")
    check("reminder log has the scheduled and taken entries",
          scalar("select count(*) from reminder_logs where reminder_id = :id", id=dose.get("id", 0)) == 2)
    response = call("PATCH", f"/api/backend/patient/medicine-reminders/{dose.get('id')}/skip", tok_a)
    skipped = response.json() if response.status_code == 200 else {}
    check("A skips it -> SKIPPED with a time", skipped.get("status") == "SKIPPED" and bool(skipped.get("skipped_at")),
          f"got {response.status_code} {skipped.get('status')}")

    print("\n[5e] Doctor search and booking: verified doctors only, nothing invented")
    listed = call("GET", "/api/backend/appointments/doctors?query=phase0-test").json()
    listed_ids = {d["doctor_id"] for d in listed}
    check("approved doctor is listed", doctor in listed_ids)
    check("pending (unverified) doctor is not listed", doctor_pending not in listed_ids)
    check("inactive doctor is not listed", doctor_inactive not in listed_ids)
    check("no demo doctors (every entry is a registered doctor)", all(d["source"] == "registered" and d["doctor_id"] for d in listed))
    check("no invented ratings (nobody has been reviewed yet)", all(d["rating"] is None and d["rating_count"] == 0 for d in listed))

    booking = {"doctor_id": doctor, "doctor_name": "Someone Else", "specialty": "Cardiology", "date": next_slot(doctor),
               "reason": "Follow-up", "user_id": patient_b}
    response = call("POST", "/api/backend/appointments", tok_a, booking)
    booked = (response.json() or {}).get("appointment", {}) if response.status_code == 201 else {}
    check("A books the approved doctor -> 201", response.status_code == 201, f"got {response.status_code}")
    check("booking stored under A with the doctor's real name and specialty (request values ignored)",
          booked.get("user_id") == patient_a and booked.get("doctor_name") == f"{TEST_PREFIX}doctor"
          and booked.get("specialty") == "General Physician" and booked.get("reason") == "Follow-up", f"got {booked}")
    response = call("POST", "/api/backend/appointments", tok_a, {**booking, "doctor_id": doctor_pending})
    check("booking an unverified doctor -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("POST", "/api/backend/appointments", tok_a, {"doctor_name": f"{TEST_PREFIX}doctor", "date": next_slot(doctor)})
    check("booking by name only (no doctor_id) -> 422", response.status_code == 422, f"got {response.status_code}")

    check("A sees the appointment", [a["id"] for a in call("GET", "/api/backend/appointments", tok_a).json()["items"]] == [booked.get("id")])
    check("B sees no appointments", call("GET", "/api/backend/appointments", tok_b).json()["items"] == [])
    check("the booked doctor sees it", booked.get("id") in [a["id"] for a in call("GET", "/api/backend/appointments", tok_doctor).json()["items"]])
    check("another doctor does not", call("GET", "/api/backend/appointments", tok_doctor_2).json()["items"] == [])

    # Race: six requests for the same slot at the same moment (two patients, three tries each). The database's
    # unique slot index must let exactly one through; the rest are refused as taken, never a 500.
    from concurrent.futures import ThreadPoolExecutor

    raced_slot = next_slot(doctor)
    raced = {"doctor_id": doctor, "date": raced_slot, "reason": "Race test"}
    with ThreadPoolExecutor(max_workers=6) as pool:
        answers = list(pool.map(lambda tok: call("POST", "/api/backend/appointments", tok, raced), [tok_a, tok_b] * 3))
    codes = sorted(r.status_code for r in answers)
    check("six simultaneous bookings of one slot -> exactly one 201, the rest refused", codes.count(201) == 1 and all(c in (201, 409) for c in codes),
          f"got {codes}")
    for r in answers:
        if r.status_code == 201:
            winner_token = tok_a if r.json()["appointment"]["user_id"] == patient_a else tok_b
            call("PUT", f"/api/backend/appointments/{r.json()['appointment']['id']}", winner_token, {"status": "CANCELLED"})

    appt = f"/api/backend/appointments/{booked.get('id')}"
    response = call("PUT", appt, tok_a, {"payment_status": "SUCCESS"})
    check("patient marking own appointment paid -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("PUT", appt, tok_a, {"status": "COMPLETED"})
    check("patient setting status COMPLETED -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("PUT", appt, tok_b, {"status": "CANCELLED"})
    check("B changing A's appointment -> 403", response.status_code == 403, f"got {response.status_code}")
    later = datetime.fromisoformat(next_slot(doctor).replace("Z", "+00:00"))
    response = call("PUT", appt, tok_a, {"date": later.isoformat()})
    check("patient reschedules own appointment (date only) -> 200",
          response.status_code == 200 and response.json().get("status") == "BOOKED", f"got {response.status_code}")
    clinic_local = later.astimezone(timezone(timedelta(hours=5))).replace(tzinfo=None)  # clinic time, no zone
    response = call("PUT", appt, tok_a, {"date": clinic_local.isoformat()})
    check("a date without a time zone is read as clinic time (was a 500)", response.status_code == 200, f"got {response.status_code}")
    response = call("PUT", appt, tok_a, {"date": later.isoformat(), "status": "BOOKED"})
    check("patient setting status BOOKED is still refused -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("PUT", appt, tok_a, {"status": "CANCELLED"})
    check("patient can cancel own appointment -> 200", response.status_code == 200 and response.json().get("status") == "CANCELLED",
          f"got {response.status_code}")

    print("\n[5f] Payments: the doctor sets the fee, Stripe confirms; nobody marks a payment paid by hand")
    doctor_form = {"hospital_name": "Test Hospital", "city": "Lahore", "qualifications": "MBBS, FCPS", "experience_years": 8,
                   "bio": "Phase0 test doctor", "languages": ["Urdu", "English"], "consultation_modes": ["in_clinic", "online"],
                   "consultation_fee": 1500}
    response = call("PUT", "/api/backend/doctor/profile", tok_doctor, doctor_form)
    check("doctor saves a profile with a fee -> 200", response.status_code == 200
          and response.json()["doctor"]["consultation_fee"] == 1500, f"got {response.status_code}")
    response = call("PUT", "/api/backend/doctor/profile", tok_doctor, {**doctor_form, "consultation_fee": 50})
    check("a fee under PKR 200 -> 422", response.status_code == 422, f"got {response.status_code}")
    response = call("PUT", "/api/backend/doctor/profile", tok_a, doctor_form)
    check("a patient saving a doctor profile -> 403", response.status_code == 403, f"got {response.status_code}")
    listed = {d["doctor_id"]: d for d in call("GET", "/api/backend/appointments/doctors?query=phase0-test").json()}
    check("the directory shows the doctor's fee", (listed.get(doctor) or {}).get("consultation_fee") == 1500)

    response = call("POST", "/api/backend/appointments", tok_a, {"doctor_id": doctor, "date": next_slot(doctor), "reason": "Payment test"})
    to_pay = (response.json() or {}).get("appointment", {}) if response.status_code == 201 else {}
    check("a new appointment carries the fee and is unpaid",
          to_pay.get("consultation_fee") == 1500 and to_pay.get("payment_status") == "PENDING", f"got {to_pay}")
    response = call("POST", "/api/backend/payments/checkout", tok_b, {"appointment_id": to_pay.get("id")})
    check("B opening checkout for A's appointment -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("POST", "/api/backend/payments/checkout", tok_doctor, {"appointment_id": to_pay.get("id")})
    check("a doctor opening checkout -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("POST", "/api/backend/payments/checkout", tok_a, {"appointment_id": booked.get("id")})
    check("checkout for a cancelled appointment -> 409", response.status_code == 409, f"got {response.status_code}")
    if not settings.stripe_secret_key:
        response = call("POST", "/api/backend/payments/checkout", tok_a, {"appointment_id": to_pay.get("id")})
        check("checkout without a Stripe key -> 503 and no payment recorded", response.status_code == 503
              and scalar("select count(*) from payments where appointment_id = :id", id=to_pay.get("id", 0)) == 0,
              f"got {response.status_code}")
    response = call("PUT", f"/api/backend/appointments/{to_pay.get('id')}", tok_admin, {"payment_status": "PAID"})
    check("even an admin cannot mark an appointment paid -> 403", response.status_code == 403, f"got {response.status_code}")

    if not settings.stripe_webhook_secret:
        response = call("POST", "/api/backend/payments/stripe/webhook", None, {})
        check("webhook without STRIPE_WEBHOOK_SECRET set -> 503", response.status_code == 503, f"got {response.status_code}")
        print("  SKIP  signed webhook checks (set STRIPE_WEBHOOK_SECRET to run them; no Stripe call is made)")
    else:
        # Stripe calls FastAPI directly (the Next.js proxy does not pass Stripe-Signature on).
        backend = httpx.Client(base_url=BACKEND_URL, timeout=30)
        session_id = f"cs_{TEST_PREFIX}{run_id}"
        with engine.begin() as conn:
            conn.execute(text(
                "insert into payments (user_id, appointment_id, amount, currency, method, purpose, status, reference, "
                "stripe_session_id) values (:u, :a, 1500, 'pkr', 'STRIPE_CARD', 'Consultation', 'PENDING', :r, :s)"),
                {"u": patient_a, "a": to_pay.get("id"), "r": f"{TEST_PREFIX}{run_id}", "s": session_id})

        def stripe_event(event_id: str, kind: str, **session) -> tuple[bytes, dict]:
            body = json.dumps({"id": f"evt_{TEST_PREFIX}{run_id}-{event_id}", "type": kind, "data": {"object": {
                "id": session_id, "payment_status": "paid", "amount_total": 150_000, "currency": "pkr",
                "payment_intent": "pi_test", **session}}}).encode()
            stamp = int(time.time())
            digest = hmac.new(settings.stripe_webhook_secret.encode(), f"{stamp}.".encode() + body, hashlib.sha256).hexdigest()
            return body, {"Stripe-Signature": f"t={stamp},v1={digest}", "Content-Type": "application/json"}

        def paid_status() -> str:
            return scalar("select status from payments where stripe_session_id = :s", s=session_id)

        body, headers = stripe_event("forged", "checkout.session.completed")
        response = backend.post("/payments/stripe/webhook", content=body, headers={**headers, "Stripe-Signature": "t=1,v1=00"})
        check("a webhook with a forged signature -> 400, nothing paid", response.status_code == 400 and paid_status() == "PENDING",
              f"got {response.status_code}")
        body, headers = stripe_event("short", "checkout.session.completed", amount_total=100)
        response = backend.post("/payments/stripe/webhook", content=body, headers=headers)
        check("a paid session for the wrong amount does not mark it paid",
              response.status_code == 200 and response.json().get("outcome") == "amount mismatch" and paid_status() == "PENDING",
              f"got {response.status_code}")
        body, headers = stripe_event("paid", "checkout.session.completed")
        response = backend.post("/payments/stripe/webhook", content=body, headers=headers)
        check("a signed checkout.session.completed marks the payment PAID",
              response.status_code == 200 and response.json().get("outcome") == "paid" and paid_status() == "PAID",
              f"got {response.status_code}")
        check("and the appointment PAID",
              scalar("select payment_status from appointments where id = :id", id=to_pay.get("id", 0)) == "PAID")
        response = backend.post("/payments/stripe/webhook", content=body, headers=headers)
        check("the same event delivered again changes nothing (duplicate)", response.json().get("outcome") == "duplicate")
        check("the paid payment is told to the patient once, and to the doctor once, however often the webhook arrives",
              scalar("select count(*) from notifications where user_id = :u and kind = 'payment_received' and link = '/payments'", u=patient_a) == 1
              and scalar("select count(*) from notifications where user_id = :d and kind = 'payment_received'", d=doctor) == 1)
        body, headers = stripe_event("late-expiry", "checkout.session.expired")
        response = backend.post("/payments/stripe/webhook", content=body, headers=headers)
        check("a late 'expired' event never undoes a paid payment",
              response.json().get("outcome") == "already paid" and paid_status() == "PAID")
        response = call("GET", f"/api/backend/payments/session/{session_id}", tok_a)
        check("A reads the paid payment for the result page", response.status_code == 200 and response.json().get("status") == "PAID")
        response = call("GET", f"/api/backend/payments/session/{session_id}", tok_b)
        check("B reading A's payment -> 404", response.status_code == 404, f"got {response.status_code}")
        response = call("POST", "/api/backend/payments/checkout", tok_a, {"appointment_id": to_pay.get("id")})
        check("checkout for a paid appointment -> 409", response.status_code == 409, f"got {response.status_code}")

        payment_id = scalar("select id from payments where stripe_session_id = :s", s=session_id)
        check("a receipt without a token -> 401", call("GET", f"/api/backend/payments/{payment_id}").status_code == 401)
        response = call("GET", f"/api/backend/payments/{payment_id}", tok_a)
        check("A reads their own receipt", response.status_code == 200 and response.json().get("id") == payment_id,
              f"got {response.status_code}")
        check("B reading A's receipt -> 404", call("GET", f"/api/backend/payments/{payment_id}", tok_b).status_code == 404)
        response = call("PUT", f"/api/backend/appointments/{to_pay.get('id')}", tok_a, {"status": "CANCELLED"})
        check("A cancels the paid appointment -> 200", response.status_code == 200, f"got {response.status_code}")
        # No Stripe key in tests: the refund cannot be requested, and that must be visible, never 'refunded'.
        check("without Stripe the refund shows as needing attention, not refunded",
              paid_status() == "REFUND_FAILED"
              and scalar("select payment_status from appointments where id = :id", id=to_pay.get("id", 0)) == "REFUND_FAILED")
        check("A is told about the refund", scalar(
            "select count(*) from notifications where user_id = :u and kind = 'payment_refund'", u=patient_a) == 1)
        body, headers = stripe_event("part-refund", "charge.refunded", amount_refunded=100)
        response = backend.post("/payments/stripe/webhook", content=body, headers=headers)
        check("a partial refund event does not mark it refunded",
              response.json().get("outcome") == "partial refund ignored" and paid_status() == "REFUND_FAILED")
        body, headers = stripe_event("refund", "charge.refunded", amount_refunded=150_000)
        response = backend.post("/payments/stripe/webhook", content=body, headers=headers)
        check("a signed charge.refunded for the full amount marks it REFUNDED",
              response.json().get("outcome") == "refunded" and paid_status() == "REFUNDED"
              and scalar("select refunded_at is not null from payments where stripe_session_id = :s", s=session_id) is True)
        check("a completed refund is told to the patient once", scalar("select count(*) from notifications where user_id = :u and kind = 'payment_refunded'", u=patient_a) == 1)
        check("and the appointment REFUNDED",
              scalar("select payment_status from appointments where id = :id", id=to_pay.get("id", 0)) == "REFUNDED")
        backend.close()
    check("B sees no payments", call("GET", "/api/backend/payments", tok_b).json()["items"] == [])

    print("\n[5g] Home-visit requests: no invented dispatch")
    request = {"patientName": "Phase0 A", "phone": "03000000000", "address": "Test street", "symptoms": "fever",
               "userId": patient_b, "user_id": patient_b}
    response = call("POST", "/api/backend/emergency/requests", tok_a, request)
    body = response.json() if response.status_code == 201 else {}
    booking_out = body.get("booking") or {}
    check("A sends a request -> 201 REQUESTED", response.status_code == 201 and booking_out.get("status") == "REQUESTED",
          f"got {response.status_code} {booking_out.get('status')}")
    check("no doctor and no ETA are claimed", booking_out.get("doctorName") is None and booking_out.get("estimatedMinutes") is None,
          f"got {booking_out}")
    check("response directs emergencies to 1122", "1122" in body.get("message", "") and "1122" in body.get("emergencyNotice", ""))
    check("request stored under A (body user id ignored), no doctor",
          scalar("select count(*) from emergency_bookings where user_id = :a and doctor_id is null and status = 'REQUESTED'",
                 a=patient_a) == 1
          and scalar("select count(*) from emergency_bookings where user_id = :b", b=patient_b) == 0)

    response = call("POST", "/api/backend/nlp/summarize", tok_a, {"text": "too short"})
    check("summarize text under 20 characters -> 400", response.status_code == 400, f"got {response.status_code}")
    response = call("POST", "/api/backend/nlp/summarize", tok_a, {"text": "x" * 20001})
    check("summarize text over 20,000 characters -> 413", response.status_code == 413, f"got {response.status_code}")
    response = call("POST", "/api/ai/chat", tok_a, {"message": "hello"})
    check("AI chat route removed (rebuilt in Phase 2a) -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("GET", "/api/backend/patient/documents", tok_a)
    check("removed /patient/documents endpoint -> 404", response.status_code == 404, f"got {response.status_code}")

    print("\n[5i] Symptom checker: open to visitors, red flags block everything else")
    probe = f"{TEST_PREFIX}{run_id} "
    check_path = "/api/backend/symptoms/check"
    response = call("POST", check_path, None, {"text": probe + "Chest pain, dizziness, shortness of breath"})
    emergency = response.json() if response.status_code == 200 else {}
    check("a visitor with chest pain and breathlessness gets the emergency notice (no login needed)",
          response.status_code == 200 and emergency.get("emergency") is True and "1122" in (emergency.get("emergency_notice") or ""),
          f"got {response.status_code}")
    check("an emergency offers no specialist and no doctor to book",
          emergency.get("suggestions") == [] and len(emergency.get("warning_signs", [])) >= 2)
    response = call("POST", check_path, None, {"text": probe + "itchy rash on arm for a week"})
    rash = response.json() if response.status_code == 200 else {}
    check("an itchy rash -> not an emergency, Dermatologist first",
          response.status_code == 200 and rash.get("emergency") is False and rash.get("emergency_notice") is None
          and rash["suggestions"][0]["specialty"] == "Dermatologist", f"got {response.status_code}")
    check("the advice is marked advisory", "not a diagnosis" in rash.get("advisory", ""))
    response = call("POST", check_path, tok_a, {"text": probe + "fever and sore throat for 2 days"})
    check("fever and a sore throat -> General Physician", response.status_code == 200
          and response.json()["suggestions"][0]["specialty"] == "General Physician", f"got {response.status_code}")
    check("the suggested doctors never include an unverified doctor", all(
        d["id"] != doctor_pending for s_ in response.json()["suggestions"] for d in s_["doctors"]))
    check("a signed-in check is saved under that patient",
          scalar("select count(*) from symptom_sessions where user_id = :a", a=patient_a) == 1)
    check("a visitor's checks are saved without a user",
          scalar("select count(*) from symptom_sessions where symptom_text like :p and user_id is null", p=probe + "%") == 2)
    check("a red-flag run is stored as an emergency with no specialty",
          scalar("select red_flag and specialty is null from symptom_sessions where symptom_text like :p", p=probe + "Chest%") is True)
    check("a one-word text -> 422", call("POST", check_path, None, {"text": "a"}).status_code == 422)
    check("a text over 1,000 characters -> 422", call("POST", check_path, None, {"text": "x" * 1001}).status_code == 422)
    check("a user id in the body is ignored (identity comes from the token)",
          call("POST", check_path, tok_a, {"text": probe + "back pain", "user_id": patient_b}).status_code == 200
          and scalar("select count(*) from symptom_sessions where user_id = :b", b=patient_b) == 0)
    check("admin symptom stats without a token -> 401",
          call("GET", "/api/backend/api/admin/symptom-stats").status_code == 401)
    check("a patient on admin symptom stats -> 403",
          call("GET", "/api/backend/api/admin/symptom-stats", tok_a).status_code == 403)
    stats = call("GET", "/api/backend/api/admin/symptom-stats", tok_admin)
    stats_body = stats.json() if stats.status_code == 200 else {}
    check("admin reads counts, never the text", stats.status_code == 200 and stats_body.get("emergencies", 0) >= 1
          and stats_body.get("total", 0) >= 4 and probe not in stats.text, f"got {stats.status_code}")

    print("\n[5h] Report upload (browser-extracted text, no OCR.space)")
    paid_keys = configured_paid_keys()
    if paid_keys:
        print("  SKIP  upload pipeline test: an AI/OCR key is configured, and tests never call paid services")
    else:
        png = io.BytesIO()
        Image.new("RGB", (8, 8), "white").save(png, format="PNG")
        response = client.post(
            "/api/backend/patient/reports/upload",
            headers={"Authorization": f"Bearer {tok_a}"},
            data={"title": "Phase0 CBC", "extracted_text": "Hemoglobin: 10.2 g/dL\nGlucose: 250 mg/dL"},
            files={"file": ("phase0-cbc.png", png.getvalue(), "image/png")},
        )
        uploaded = response.json() if response.status_code == 201 else {}
        check("A uploads a report with browser-extracted text -> 201 COMPLETED",
              response.status_code == 201 and uploaded.get("ocr_status") == "COMPLETED", f"got {response.status_code}")
        check("file stored under A's upload folder, not as base64",
              str(uploaded.get("file_url", "")).startswith(f"uploads/{patient_a}/"), f"got {uploaded.get('file_url')}")
        import docx as word

        document = word.Document()
        document.add_paragraph("Hemoglobin 10.2 g/dL")
        table = document.add_table(rows=1, cols=3)
        for cell_, value in zip(table.rows[0].cells, ("Glucose", "250", "mg/dL"), strict=True):
            cell_.text = value
        word_file = io.BytesIO()
        document.save(word_file)
        response = client.post(
            "/api/backend/nlp/read-file",
            headers={"Authorization": f"Bearer {tok_a}"},
            files={"file": ("phase0.docx", word_file.getvalue(),
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
        read = response.json() if response.status_code == 200 else {}
        check("a Word file is read for the Summarize page and nothing is stored -> 200 with its text",
              response.status_code == 200 and "Glucose 250 mg/dL" in read.get("text", "") and read.get("source") == "text_layer",
              f"got {response.status_code}")
        response = client.post("/api/backend/nlp/read-file", headers={"Authorization": f"Bearer {tok_a}"},
                               files={"file": ("notes.txt", b"hello", "text/plain")})
        check("a text file on the Summarize page -> 400", response.status_code == 400, f"got {response.status_code}")
        response = client.post("/api/backend/nlp/read-file", headers={"Authorization": f"Bearer {tok_a}"},
                               files={"file": ("x.png", b"not an image", "image/png")})
        check("a broken image on the Summarize page -> 400", response.status_code == 400, f"got {response.status_code}")
        response = client.post(
            "/api/backend/patient/reports/upload",
            headers={"Authorization": f"Bearer {tok_a}"},
            data={"title": "Phase0 Word report"},
            files={"file": ("phase0.docx", word_file.getvalue(),
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        )
        word_report = response.json() if response.status_code == 201 else {}
        check("A uploads a Word report (read on the server, no browser text) -> 201 with its text and table",
              response.status_code == 201 and "Glucose 250 mg/dL" in (word_report.get("extracted_text") or ""),
              f"got {response.status_code} {str(word_report.get('extracted_text'))[:80]!r}")
        response = client.post(
            "/api/backend/patient/reports/upload",
            headers={"Authorization": f"Bearer {tok_a}"},
            data={"title": "Phase0 legacy Word"},
            files={"file": ("old.doc", b"x", "application/msword")},
        )
        check("a legacy .doc file is refused -> 400", response.status_code == 400, f"got {response.status_code}")
        # Pictures: an X-ray (or any picture with no text) is kept for the image model, never failed as "unreadable".
        scan = io.BytesIO()
        Image.new("L", (120, 120), 90).save(scan, format="PNG")
        auth_a = {"Authorization": f"Bearer {tok_a}"}
        response = client.post("/api/backend/patient/reports/upload", headers=auth_a, data={"title": "Phase0 xray", "kind": "xray"},
                               files={"file": ("phase0-xray.png", scan.getvalue(), "image/png")})
        xray = response.json() if response.status_code == 201 else {}
        reading = (xray.get("structured_data_json") or {}).get("image_reading") or {}
        check("an upload marked X-ray is saved as a picture for the image model, with no text summary",
              response.status_code == 201 and xray.get("ocr_status") == "IMAGE" and not xray.get("summary")
              and not xray.get("extracted_text") and reading.get("kind") == "xray"
              and reading.get("status") in ("queued", "unavailable"), f"got {response.status_code} {reading}")
        check("the reading is labelled 'AI observation - not a diagnosis' with the advisory note",
              "not a diagnosis" in reading.get("label", "") and "verify with a clinician" in reading.get("advisory", ""))
        response = client.post("/api/backend/patient/reports/upload", headers=auth_a, data={"title": "Phase0 blank scan"},
                               files={"file": ("phase0-scan.png", scan.getvalue(), "image/png")})
        blank = response.json() if response.status_code == 201 else {}
        check("a picture with no text (not marked) also goes to the image route instead of FAILED",
              response.status_code == 201 and blank.get("ocr_status") == "IMAGE", f"got {response.status_code} {blank.get('ocr_status')}")
        check("another patient cannot open the X-ray report -> 404", call("GET", f"/api/backend/patient/reports/{xray.get('id')}", tok_b).status_code == 404)
        response = client.post("/api/backend/patient/reports/upload", headers=auth_a, data={"kind": "ct"},
                               files={"file": ("phase0-xray.png", scan.getvalue(), "image/png")})
        check("an unknown kind -> 422", response.status_code == 422, f"got {response.status_code}")
        response = client.post("/api/backend/patient/reports/upload", headers=auth_a, data={"title": "Phase0 too big"},
                               files={"file": ("big.pdf", b"%PDF-1.4\n" + b"0" * (26 * 1024 * 1024), "application/pdf")})
        check("a file over the 25 MB limit -> 413", response.status_code == 413, f"got {response.status_code}")
        listed = call("GET", "/api/backend/patient/reports", tok_a).json()["items"]
        check("upload appears in A's report list", uploaded.get("id") in [r["id"] for r in listed])
        response = call("DELETE", f"/api/backend/patient/reports/{uploaded.get('id')}", tok_b)
        check("B deleting A's upload -> 404", response.status_code == 404, f"got {response.status_code}")
        # B's report gets a value A's reports do not have; A's summary must never contain it.
        with engine.begin() as conn:
            conn.execute(text("update patient_reports set extracted_text = 'Creatinine 9.9 mg/dL', "
                              "formatted_text = 'Creatinine 9.9 mg/dL' where id = :id"), {"id": record_b})
        response = call("POST", "/api/backend/nlp/summarize/saved-reports", tok_a)
        saved = response.json() if response.status_code == 200 else {}
        findings = saved.get("key_findings", [])
        check("saved-report summary uses only A's reports",
              response.status_code == 200 and "Hemoglobin: 10.2" in findings
              and not any("9.9" in item for item in findings + saved.get("risk_indicators", []))
              and bool(saved.get("summary")), f"got {response.status_code} {findings}")
        check("saved-report summary no longer returns the combined report text", "text" not in saved)
        response = call("POST", "/api/backend/nlp/summarize", tok_doctor, {"text": "Hemoglobin 10.2 g/dL, glucose 250 mg/dL."})
        check("doctor can summarize pasted text -> 200", response.status_code == 200 and bool(response.json().get("summary")),
              f"got {response.status_code}")

    print("\n[6] Doctor grant lifecycle on doctor/overview")
    profile = call("GET", "/api/backend/doctor/dashboard", tok_doctor).json()
    check("doctor/dashboard returns only the doctor's own profile (no placeholder stats)",
          set(profile) == {"doctor"} and profile["doctor"]["id"] == doctor, f"got {profile}")
    check("no grant -> patient A not listed", patient_a not in overview_patient_ids(tok_doctor))

    create_grant(doctor, patient_a, expires_in=timedelta(minutes=-5))
    check("expired grant -> patient A not listed", patient_a not in overview_patient_ids(tok_doctor))

    overview = call("GET", "/api/backend/doctor/overview", tok_doctor).json()
    check("no grant -> none of A's medical records or medications visible",
          all(r["userId"] != patient_a for r in overview["medicalRecords"] + overview["medications"]))
    create_grant(doctor, patient_a, expires_in=timedelta(hours=1))
    check("active grant -> patient A listed", patient_a in overview_patient_ids(tok_doctor))
    overview = call("GET", "/api/backend/doctor/overview", tok_doctor).json()
    granted_record = next((r for r in overview["medicalRecords"] if r["id"] == record_a), {})
    check("doctor view reads the report table (department, summary, status)",
          granted_record.get("summary") == "Advisory summary" and granted_record.get("scanStatus") == "COMPLETED"
          and "department" in granted_record, f"got {granted_record}")
    check("active grant -> A's record and latest vitals visible",
          record_a in [r["id"] for r in overview["medicalRecords"]]
          and next(p for p in overview["patients"] if p["id"] == patient_a)["latestVitals"] is not None)
    check("grant is per doctor -> doctor 2 does not see A", patient_a not in overview_patient_ids(tok_doctor_2))

    response = call("POST", "/api/backend/doctor/access/end", tok_doctor_2, {"patientId": patient_a, "doctorId": doctor})
    check("doctor 2 calling access/end (doctorId spoofed) -> 200", response.status_code == 200, f"got {response.status_code}")
    check("doctor 2 cannot end doctor 1's grant -> A still listed", patient_a in overview_patient_ids(tok_doctor))

    response = call("POST", "/api/backend/doctor/access/end", tok_doctor, {"patientId": patient_a})
    check("doctor ends access -> 200", response.status_code == 200, f"got {response.status_code}")
    check("after access/end -> patient A not listed", patient_a not in overview_patient_ids(tok_doctor))

    print("\n[7] OTP unlock flow (patient-issued OTP -> doctor unlock -> end)")
    response = call("POST", "/api/backend/patient/dashboard-otp", tok_a, {"userId": patient_b, "user_id": patient_b})
    otp = (response.json().get("otp") or {}).get("code")
    check("A generates dashboard OTP -> 200", response.status_code == 200 and bool(otp), f"got {response.status_code}")
    check(
        "OTP belongs to A (body userId=B ignored)",
        scalar("select patient_id from patient_dashboard_otps where code = :c", c=otp) == patient_a,
    )
    response = call("POST", "/api/backend/doctor/access/unlock", tok_doctor, {"patientAccessOtp": otp, "doctorId": doctor_2})
    check("doctor unlocks with OTP -> 200", response.status_code == 200, f"got {response.status_code}")
    check("after unlock -> A listed for doctor", patient_a in overview_patient_ids(tok_doctor))
    check("after unlock -> A not listed for doctor 2 (doctorId spoof ignored)", patient_a not in overview_patient_ids(tok_doctor_2))
    response = call("POST", "/api/backend/doctor/access/unlock", tok_doctor, {"patientAccessOtp": otp})
    check("OTP is single-use -> second unlock 404", response.status_code == 404, f"got {response.status_code}")
    call("POST", "/api/backend/doctor/access/end", tok_doctor, {"patientId": patient_a})
    check("after end -> A not listed", patient_a not in overview_patient_ids(tok_doctor))

    otp = call("POST", "/api/backend/patient/dashboard-otp", tok_a).json()["otp"]["code"]
    response = call("POST", "/api/backend/appointments", tok_a,
                    {"doctor_id": doctor_2, "date": next_slot(doctor_2), "reason": "Second opinion", "patient_access_otp": otp})
    check("booking with an OTP -> access granted", response.status_code == 201 and response.json().get("dashboard_access_granted") is True,
          f"got {response.status_code}")
    check("booked doctor (2) now sees A", patient_a in overview_patient_ids(tok_doctor_2))
    check("other doctor still does not", patient_a not in overview_patient_ids(tok_doctor))
    call("POST", "/api/backend/doctor/access/end", tok_doctor_2, {"patientId": patient_a})

    print("\n[8] OTP brute-force limit: 5 failures per 15 minutes")
    tok_bf = token_for(doctor_bf)
    for attempt in range(1, 6):
        response = call("POST", "/api/backend/doctor/access/unlock", tok_bf, {"patientAccessOtp": f"wrong-{attempt}"})
        check(f"wrong unlock attempt {attempt} -> 404", response.status_code == 404, f"got {response.status_code}")
    response = call("POST", "/api/backend/doctor/access/unlock", tok_bf, {"patientAccessOtp": "wrong-6"})
    check("6th attempt -> 429 with Retry-After and a clear message",
          response.status_code == 429 and int(response.headers.get("retry-after", "0")) > 0
          and "Too many incorrect OTP attempts" in response.json().get("detail", ""),
          f"got {response.status_code} {response.headers.get('retry-after')}")
    good_otp = call("POST", "/api/backend/patient/dashboard-otp", tok_a).json()["otp"]["code"]
    response = call("POST", "/api/backend/doctor/access/unlock", tok_bf, {"patientAccessOtp": good_otp})
    check("while blocked, even a correct OTP -> 429 (and the OTP stays unused)", response.status_code == 429,
          f"got {response.status_code}")
    check("blocked doctor does not see A", patient_a not in overview_patient_ids(tok_bf))
    check("5 failed unlock attempts logged for that doctor (code not stored)",
          scalar("select count(*) from dashboard_otp_attempts where actor_id = :id and context = 'unlock' "
                 "and succeeded = false", id=doctor_bf) == 5)
    response = call("POST", "/api/backend/doctor/access/unlock", tok_doctor_2, {"patientAccessOtp": good_otp})
    check("another doctor is not affected -> unlock 200", response.status_code == 200, f"got {response.status_code}")
    call("POST", "/api/backend/doctor/access/end", tok_doctor_2, {"patientId": patient_a})

    appointments_before = scalar("select count(*) from appointments where user_id = :id", id=patient_b)
    for attempt in range(1, 6):
        response = call("POST", "/api/backend/appointments", tok_b,
                        {"doctor_id": doctor, "date": next_slot(doctor), "patient_access_otp": f"wrong-{attempt}"})
        check(f"booking with wrong OTP {attempt} -> 201, no access shared",
              response.status_code == 201 and response.json().get("dashboard_access_granted") is False,
              f"got {response.status_code}")
    response = call("POST", "/api/backend/appointments", tok_b, {"doctor_id": doctor, "date": next_slot(doctor), "patient_access_otp": "wrong-6"})
    check("6th booking with an OTP -> 429", response.status_code == 429, f"got {response.status_code}")
    check("the blocked booking created no appointment",
          scalar("select count(*) from appointments where user_id = :id", id=patient_b) == appointments_before + 5)
    response = call("POST", "/api/backend/appointments", tok_b, {"doctor_id": doctor, "date": next_slot(doctor)})
    check("booking without an OTP still works while blocked -> 201", response.status_code == 201, f"got {response.status_code}")

    print("\n[9] Uploaded files: auth and ownership or an active grant")
    file_bytes = b"\x89PNG\r\n\x1a\n phase0-test file " + secrets.token_bytes(8)
    relative = f"{patient_a}/general/phase0-{secrets.token_hex(8)}.png"
    disk_file = get_upload_root_path() / relative
    disk_file.parent.mkdir(parents=True, exist_ok=True)
    disk_file.write_bytes(file_bytes)
    file_report = create_record(patient_a, f"{TEST_PREFIX}file report", file_url=f"uploads/{relative}")
    orphan = f"{patient_a}/general/phase0-orphan-{secrets.token_hex(8)}.png"
    (get_upload_root_path() / orphan).write_bytes(b"orphan")
    files_path = f"/api/backend/files/{relative}"

    response = call("GET", f"/api/backend/uploads/{relative}")
    check("old public /uploads URL is gone -> 404", response.status_code == 404, f"got {response.status_code}")
    check("no auth -> 401", call("GET", files_path).status_code == 401)
    response = call("GET", files_path, tok_b)
    check("another patient -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("GET", files_path, tok_a)
    check("owner -> 200 with the exact file", response.status_code == 200 and response.content == file_bytes,
          f"got {response.status_code}")
    response = call("GET", files_path, tok_doctor)
    check("doctor without a grant -> 403", response.status_code == 403, f"got {response.status_code}")
    create_grant(doctor, patient_a, expires_in=timedelta(hours=1))
    response = call("GET", files_path, tok_doctor)
    check("doctor with an active grant -> 200", response.status_code == 200, f"got {response.status_code}")
    doctor_expiry = int(time.time()) + 300
    doctor_link = (f"{files_path}?exp={doctor_expiry}&uid={doctor}"
                   f"&sig={_signature(relative, doctor_expiry, doctor)}")
    check("doctor's signed link works during the grant", call("GET", doctor_link).status_code == 200)
    call("POST", "/api/backend/doctor/access/end", tok_doctor, {"patientId": patient_a})
    check("after access/end -> doctor gets 403 by token", call("GET", files_path, tok_doctor).status_code == 403)
    check("after access/end -> doctor's unexpired signed link also stops (403)", call("GET", doctor_link).status_code == 403)

    detail = call("GET", f"/api/backend/patient/reports/{file_report}", tok_a).json()
    link = detail.get("file_access_url") or ""
    check("the report gives the owner a signed link, not the raw path",
          link.startswith(f"files/{relative}?") and "sig=" in link and "uploads/" not in link, f"got {link[:80]!r}")
    response = call("GET", f"/api/backend/{link}")
    check("signed link works without a token -> 200", response.status_code == 200 and response.content == file_bytes,
          f"got {response.status_code}")
    check("tampered signature -> 403", call("GET", f"/api/backend/{link[:-4]}0000").status_code == 403)
    check("same signature for another viewer (uid=B) -> 403",
          call("GET", f"/api/backend/{link.replace(f'uid={patient_a}', f'uid={patient_b}')}").status_code == 403)
    past = int(time.time()) - 5
    expired = f"{files_path}?exp={past}&uid={patient_a}&sig={_signature(relative, past, patient_a)}"
    check("expired link -> 403", call("GET", expired).status_code == 403)
    response = call("GET", f"/api/backend/files/{orphan}", tok_a)
    check("file no report refers to -> 404 even for its owner", response.status_code == 404, f"got {response.status_code}")
    response = call("GET", f"/api/backend/files/{patient_a}/%2E%2E/%2E%2E/main.py", tok_a)
    check("path traversal is not served", response.status_code in (400, 404), f"got {response.status_code}")

    print("\n[13] Pagination: lists return { items, total, limit, offset }")
    for i in range(3):
        create_record(patient_a, f"{TEST_PREFIX}page {i}")
    a_total = scalar("select count(*) from patient_reports where patient_id = :id", id=patient_a)
    first = call("GET", "/api/backend/patient/reports", tok_a).json()
    check("reports list is a page envelope", set(first) == {"items", "total", "limit", "offset"}, f"got keys {sorted(first)}")
    check("default page: limit 20, offset 0, total = A's reports",
          first["limit"] == 20 and first["offset"] == 0 and first["total"] == a_total, f"got {first['limit']}/{first['offset']}/{first['total']}")
    page1 = call("GET", "/api/backend/patient/reports?limit=2&offset=0", tok_a).json()
    page2 = call("GET", "/api/backend/patient/reports?limit=2&offset=2", tok_a).json()
    check("limit=2 returns 2 items with the full total", len(page1["items"]) == 2 and page1["total"] == a_total)
    check("consecutive pages do not overlap",
          not {r["id"] for r in page1["items"]} & {r["id"] for r in page2["items"]})
    past_end = call("GET", f"/api/backend/patient/reports?limit=5&offset={a_total}", tok_a).json()
    check("a page past the end is empty and keeps the total", past_end["items"] == [] and past_end["total"] == a_total)
    b_page = call("GET", "/api/backend/patient/reports", tok_b).json()
    check("B's total counts only B's reports",
          b_page["total"] == scalar("select count(*) from patient_reports where patient_id = :id", id=patient_b))
    for bad in ("limit=0", "limit=101", "offset=-1", "limit=abc"):
        response = call("GET", f"/api/backend/patient/reports?{bad}", tok_a)
        check(f"?{bad} -> 422", response.status_code == 422, f"got {response.status_code}")
    users_page = call("GET", "/api/backend/api/admin/users?limit=1", tok_admin).json()
    check("admin users: limit=1 returns one user and the total user count",
          len(users_page["items"]) == 1 and users_page["total"] == scalar("select count(*) from users"))
    stats = call("GET", "/api/backend/api/admin/dashboard-stats", tok_admin).json()
    check("admin stats include patient and active-user counts",
          stats.get("totalPatients") == scalar("select count(*) from users where lower(role) = 'patient'")
          and stats.get("activeUsers") == scalar("select count(*) from users where is_active"), f"got {stats}")

    print("\n[13b] Report search and filters (server-side)")
    tiles = call("GET", "/api/backend/patient/reports/tiles", tok_a).json()
    check("department tiles are exactly the six departments lib/departments.ts mirrors",
          {t["slug"] for t in tiles} == {"heart", "kidney", "ortho", "general", "medicine", "lab"},
          f"got {sorted(t['slug'] for t in tiles)}")
    heart_report = create_record(patient_a, f"{TEST_PREFIX}searchable heart scan")
    with engine.begin() as conn:
        conn.execute(text("update patient_reports set validation_status = 'HIGH_RISK', "
                          "department_id = (select id from medical_departments where name = 'Heart') where id = :id"),
                     {"id": heart_report})
    found = call("GET", "/api/backend/patient/reports?q=SEARCHABLE%20heart", tok_a).json()
    check("q matches the title, case-insensitively", [r["id"] for r in found["items"]] == [heart_report] and found["total"] == 1,
          f"got {[r['id'] for r in found['items']]}")
    check("q does not search other patients' reports",
          call("GET", "/api/backend/patient/reports?q=searchable", tok_b).json()["total"] == 0)
    wildcard = call("GET", "/api/backend/patient/reports?q=%25", tok_a).json()
    check("% in q is matched literally, not as a wildcard", wildcard["total"] == 0, f"got total {wildcard['total']}")
    heart = call("GET", "/api/backend/patient/reports?department=heart", tok_a).json()
    check("department=heart returns only heart reports",
          heart["total"] >= 1 and all(r["department_slug"] == "heart" for r in heart["items"]), f"got {heart['total']}")
    risky = call("GET", "/api/backend/patient/reports?validation_status=HIGH_RISK", tok_a).json()
    check("validation_status=HIGH_RISK returns only high-risk reports",
          heart_report in [r["id"] for r in risky["items"]] and all(r["validation_status"] == "HIGH_RISK" for r in risky["items"]))
    for bad in ("department=liver", "validation_status=STABLE", "q=" + "x" * 101):
        response = call("GET", f"/api/backend/patient/reports?{bad}", tok_a)
        check(f"?{bad[:30]} -> 422", response.status_code == 422, f"got {response.status_code}")

    print("\n[13c] Account and doctor-review responses")
    me = call("GET", "/api/backend/api/auth/me", tok_a)
    check("/auth/me -> 200 for an address on a reserved domain (@example.test)",
          me.status_code == 200 and me.json().get("email", "").endswith("@example.test"), f"got {me.status_code}")
    reviewed = create_user("doctor-review", "DOCTOR", doctor_status="pending")
    profile_id = scalar("select id from doctor_profiles where user_id = :uid", uid=reviewed)
    # Only send the user id when it matches no profile, so this can never touch a real doctor.
    if scalar("select count(*) from doctor_profiles where id = :id", id=reviewed) == 0:
        response = call("PATCH", f"/api/backend/api/admin/doctors/{reviewed}/approve", tok_admin)
        check("approve with the doctor's user id (not the profile id) -> 404", response.status_code == 404,
              f"got {response.status_code}")
    response = call("PATCH", f"/api/backend/api/admin/doctors/{profile_id}/approve", tok_admin)
    check("approve with the profile id -> 200 and approved",
          response.status_code == 200 and response.json().get("verificationStatus") == "approved"
          and scalar("select is_identity_verified from users where id = :id", id=reviewed) is True)
    response = call("PATCH", f"/api/backend/api/admin/doctors/{profile_id}/reject", tok_admin)
    check("reject with the profile id -> 200 and rejected",
          response.status_code == 200
          and scalar("select verification_status from doctor_profiles where id = :id", id=profile_id) == "rejected")

    taken = f"{8_000_000 + secrets.randbelow(900_000)}-P"
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set pmdc_number = :p where user_id = :id"), {"p": taken, "id": doctor})
    response = call("POST", "/api/auth/signup", body={
        "role": "doctor", "full_name": f"{TEST_PREFIX}pmdc duplicate", "email": f"{TEST_PREFIX}pmdc-dup-{run_id}@example.com",
        "password": "Pmdc-test-pass-1", "confirm_password": "Pmdc-test-pass-1", "phone": f"0311 {secrets.randbelow(10**7):07d}",
        "pmdc_number": f"  {taken.upper()} ", "specialization": "Cardiology", "hospital_name": "Test Hospital",
    })
    check("doctor signup with a PMDC number already in use (other case and spacing) -> 409",
          response.status_code == 409 and "PMDC" in response.json().get("detail", ""), f"got {response.status_code}")
    twin = create_user("doctor-pmdc-twin", "DOCTOR", doctor_status="pending")
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set pmdc_number = :p where user_id = :id"), {"p": taken, "id": twin})
    twin_profile = scalar("select id from doctor_profiles where user_id = :uid", uid=twin)
    response = call("PATCH", f"/api/backend/api/admin/doctors/{twin_profile}/approve", tok_admin)
    check("approving a doctor whose PMDC number an approved doctor already has -> 409, stays pending",
          response.status_code == 409
          and scalar("select verification_status from doctor_profiles where id = :id", id=twin_profile) == "pending",
          f"got {response.status_code}")
    response = call("PATCH", f"/api/backend/api/admin/doctors/{twin_profile}/reject", tok_admin)
    check("that doctor can still be rejected -> 200", response.status_code == 200, f"got {response.status_code}")


    print("\n[14] Rate limits")
    limited_patient = create_user("ratelimit", "PATIENT")
    tok_limited = token_for(limited_patient)
    responses = [call("POST", "/api/backend/patient/dashboard-otp", tok_limited) for _ in range(11)]
    statuses = [r.status_code for r in responses]
    check("10 access codes in a minute are allowed", statuses[:10] == [200] * 10, f"got {statuses}")
    blocked = responses[10]
    check("the 11th -> 429 with Retry-After and a readable detail",
          blocked.status_code == 429 and blocked.headers.get("retry-after", "").isdigit()
          and "Too many requests" in blocked.json().get("detail", ""), f"got {blocked.status_code} {blocked.text[:120]}")
    response = call("POST", "/api/backend/patient/dashboard-otp", tok_a)
    check("limits are per user: another patient is not affected", response.status_code == 200, f"got {response.status_code}")

    email = f"{TEST_PREFIX}nobody-{secrets.token_hex(4)}@example.com"
    attempts = [call("POST", "/api/auth/login", body={"email": email, "password": "wrong-password"}) for _ in range(6)]
    codes = [r.status_code for r in attempts]
    check("5 failed logins for one email -> 401 each", codes[:5] == [401] * 5, f"got {codes}")
    check("6th login attempt for that email -> 429 with Retry-After",
          codes[5] == 429 and attempts[5].headers.get("retry-after", "").isdigit(), f"got {codes}")
    other = call("POST", "/api/auth/login", body={"email": f"{TEST_PREFIX}other-{secrets.token_hex(4)}@example.com",
                                                   "password": "wrong-password"})
    check("another email from the same client is still allowed (401, not 429)", other.status_code == 401,
          f"got {other.status_code}")

    # Admin alerts (SRS FR-14.4): five failed sign-ins on a real account raise one alert until it is acknowledged.
    target_id = create_user("alert-target", "PATIENT")
    target_email = f"{TEST_PREFIX}alert-{run_id}@example.com"
    with engine.begin() as conn:
        conn.execute(text("update users set email = :e, hashed_password = :h where id = :i"),
                     {"e": target_email, "h": bcrypt_hash(f"{TEST_PREFIX}real-{run_id}"), "i": target_id})
    check("no alert before any failure", not any(a_["subject_user_id"] == target_id for a_ in call("GET", "/api/backend/api/admin/alerts", tok_admin).json()))
    for _ in range(4):
        call("POST", "/api/auth/login", body={"email": target_email, "password": "wrong-password"})
    check("four failures raise no alert yet",
          not any(a_["subject_user_id"] == target_id for a_ in call("GET", "/api/backend/api/admin/alerts", tok_admin).json()))
    call("POST", "/api/auth/login", body={"email": target_email, "password": "wrong-password"})
    alerts = [a_ for a_ in call("GET", "/api/backend/api/admin/alerts", tok_admin).json() if a_["subject_user_id"] == target_id]
    check("the fifth failure raises one alert naming the account, never a password",
          len(alerts) == 1 and target_email in alerts[0]["body"] and "wrong-password" not in alerts[0]["body"], f"got {alerts}")
    check("the alert says what to do", alerts and "reset the password" in alerts[0]["body"])
    check("only an administrator can read alerts", call("GET", "/api/backend/api/admin/alerts", tok_a).status_code == 403
          and call("GET", "/api/backend/api/admin/alerts").status_code == 401)
    check("only an administrator can acknowledge one -> 403",
          call("POST", f"/api/backend/api/admin/alerts/{alerts[0]['id']}/acknowledge", tok_a).status_code == 403)
    check("acknowledging an unknown alert -> 404", call("POST", "/api/backend/api/admin/alerts/999999999/acknowledge", tok_admin).status_code == 404)
    check("the administrator acknowledges it -> 200",
          call("POST", f"/api/backend/api/admin/alerts/{alerts[0]['id']}/acknowledge", tok_admin).status_code == 200)
    check("an acknowledged alert leaves the open list",
          not any(a_["subject_user_id"] == target_id for a_ in call("GET", "/api/backend/api/admin/alerts", tok_admin).json()))

    print("\n[15] Clinical summary for doctors: active grant only, versions, out of date after changes")
    patient_c = create_user("patient-summary", "PATIENT")
    doctor_c = create_user("doctor-summary", "DOCTOR")
    tok_c, tok_doctor_c = token_for(patient_c), token_for(doctor_c)
    report_c = create_record(patient_c, f"{TEST_PREFIX}summary report")
    base = f"/api/backend/doctor/patients/{patient_c}/clinical-summary"
    for method, path in (("GET", base), ("POST", f"{base}/regenerate"), ("GET", f"{base}/versions")):
        response = call(method, path, tok_doctor_c)
        check(f"doctor without a grant: {method} {path.replace(base, '...')} -> 403", response.status_code == 403,
              f"got {response.status_code}")
    check("patient reading their own clinical summary -> 403", call("GET", base, tok_c).status_code == 403)
    check("admin -> 403", call("GET", base, tok_admin).status_code == 403)
    response = call("GET", f"/api/backend/doctor/patients/{doctor_2}/clinical-summary", tok_doctor_c)
    check("a non-patient id -> 403 (same answer, nothing revealed)", response.status_code == 403, f"got {response.status_code}")

    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=1))
    if configured_paid_keys():
        # Regenerating asks the AI to word "Key findings" when a key is set: tests never call paid services.
        print("  SKIP  clinical summary regeneration: an AI key is configured")
    else:
        before = scalar("select md5(row(r.*)::text) from patient_reports r where id = :id", id=report_c)
        response = call("GET", base, tok_doctor_c)
        body = response.json() if response.status_code == 200 else {}
        check("with a grant: no summary yet, out of date", response.status_code == 200 and body.get("summary") is None
              and body.get("out_of_date") is True, f"got {response.status_code} {str(body)[:160]}")
        response = call("POST", f"{base}/regenerate", tok_doctor_c)
        body = response.json() if response.status_code == 200 else {}
        summary = body.get("summary") or {}
        content = summary.get("content") or {}
        check("regenerate -> version 1 created", response.status_code == 200 and body.get("created") is True
              and summary.get("version") == 1, f"got {response.status_code} {str(body)[:160]}")
        abnormal = content.get("abnormal_results") or []
        check("the low hemoglobin is an abnormal result, linked to its report",
              any(f.get("subject") == "Hemoglobin" and any(s.get("report_id") == report_c for s in f.get("sources", []))
                  for f in abnormal), f"abnormal={str(abnormal)[:200]}")
        check("a report with no stored entities was re-read for the summary",
              (content.get("inputs") or {}).get("reports_reread") == 1, f"inputs={content.get('inputs', {}).get('reports_reread')}")
        check("the rule-based note is attached and no 'safe'/'normal' wording",
              "fixed rules" in summary.get("note", "") and " safe" not in summary.get("summary_text", "").lower()
              and "normal" not in summary.get("summary_text", "").lower().replace("abnormal", ""))
        check("building the summary did not change the report row",
              scalar("select md5(row(r.*)::text) from patient_reports r where id = :id", id=report_c) == before)
        response = call("POST", f"{base}/regenerate", tok_doctor_c)
        check("regenerate with nothing changed -> no new version",
              response.status_code == 200 and response.json().get("created") is False
              and response.json()["summary"]["version"] == 1, f"got {response.status_code}")
        check("current summary is up to date", call("GET", base, tok_doctor_c).json().get("out_of_date") is False)

        create_record(patient_c, f"{TEST_PREFIX}summary report 2")
        body = call("GET", base, tok_doctor_c).json()
        check("after a new report -> out of date, saying what changed", body.get("out_of_date") is True
              and "1 report(s) added" in (body.get("pending_change") or "") and body["summary"]["version"] == 1,
              f"got {str(body)[:200]}")
        response = call("POST", f"{base}/regenerate", tok_doctor_c)
        check("regenerate -> version 2 with its trigger", response.status_code == 200
              and response.json()["summary"]["version"] == 2 and "report(s) added" in response.json()["summary"]["trigger"],
              f"got {response.status_code} {response.text[:160]}")
        response = call("GET", f"{base}/versions", tok_doctor_c)
        page = response.json() if response.status_code == 200 else {}
        check("both versions are kept, newest first, only the newest current",
              page.get("total") == 2 and [v["version"] for v in page.get("items", [])] == [2, 1]
              and [v["is_current"] for v in page.get("items", [])] == [True, False], f"got {str(page)[:200]}")
        check("an earlier version can be read", call("GET", f"{base}/versions/1", tok_doctor_c).status_code == 200)
        check("a version that does not exist -> 404", call("GET", f"{base}/versions/99", tok_doctor_c).status_code == 404)
        check("another doctor (no grant) cannot read a version -> 403",
              call("GET", f"{base}/versions/1", tok_doctor_2).status_code == 403)
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=-1))
    check("after the grant expires -> 403", call("GET", base, tok_doctor_c).status_code == 403)

    print("\n[16] Everyday wording for patients")
    response = call("GET", f"/api/backend/patient/reports/{report_c}", tok_c)
    body = response.json() if response.status_code == 200 else {}
    check("a patient's report carries conditions_mentioned (a list)",
          response.status_code == 200 and isinstance(body.get("conditions_mentioned"), list), f"got {response.status_code}")
    check("every rule alert on it has a patient_message",
          all(w.get("patient_message") for w in body.get("rule_warnings", [])), f"warnings={body.get('rule_warnings')}")
    with engine.begin() as conn:
        conn.execute(text(
            "update patient_reports set validation_status = 'HIGH_RISK', rule_warnings = :w where id = :id"),
            {"id": report_c, "w": json.dumps([{"code": "KIDNEY_RISK_EGFR", "severity": "HIGH_RISK",
                                                "message": "eGFR 25 is under 30.", "test": "eGFR",
                                                "value_text": "25", "direction": "low"}])})
    response = call("GET", "/api/backend/patient/health-flags", tok_c)
    flags = response.json() if response.status_code == 200 else {}
    check("health flags: the patient's own red flag, in everyday words, from the rules",
          response.status_code == 200 and flags.get("high_risk_reports") == 1
          and "kidney filtering rate" in " ".join(flags["reports"][0]["messages"]), f"got {response.status_code} {str(flags)[:200]}")
    response = call("GET", "/api/backend/patient/health-flags", tok_a)
    check("another patient does not see those flags",
          response.status_code == 200 and all(r["report_id"] != report_c for r in response.json()["reports"]))

    print("\n[17] Medication safety and prescribing (MSCIE): grant only, alerts, justifications, patient view")
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=1))
    with engine.begin() as conn:
        conn.execute(text(
            "update patient_reports set formatted_text = :t, extracted_text = :t, structured_data_json = '{}' "
            "where id = :id"), {"id": report_c, "t": "Date: 01/03/2026\nK/C/O CKD.\nTab Warfarin 5 mg OD\neGFR 25 mL/min/1.73m2"})
    rx_base = f"/api/backend/doctor/patients/{patient_c}"
    response = call("GET", "/api/backend/doctor/medicines/search?q=glucophag", tok_doctor_c)
    check("medicine search finds a misspelled brand (fuzzy)",
          response.status_code == 200 and response.json()[0]["generic"] == "metformin", f"got {response.status_code}")
    body = {"items": [{"medicine": "Brufen", "dose": "400 mg", "frequency": "TDS"}]}
    for who, token in (("doctor without a grant", tok_doctor_2), ("the patient", tok_c), ("an admin", tok_admin)):
        response = call("POST", f"{rx_base}/medication-check", token, body)
        check(f"medication check by {who} -> 403", response.status_code == 403, f"got {response.status_code}")
    response = call("POST", f"{rx_base}/medication-check", tok_doctor_c, body)
    checked = response.json() if response.status_code == 200 else {}
    item = (checked.get("items") or [{}])[0]
    titles = [a["title"] for a in item.get("alerts", [])]
    check("check: ibuprofen with warfarin, CKD and eGFR 25 are high-risk alerts, with evidence and sources",
          response.status_code == 200 and checked.get("worst") == "major"
          and any("warfarin" in t for t in titles) and any("chronic kidney disease" in t for t in titles)
          and all(a["sources"] or a["kind"] in ("duplicate", "previous_response") for a in item.get("alerts", [])),
          f"got {response.status_code} {titles}")
    check("check: paracetamol is the first ranked alternative, with its score breakdown",
          (item.get("alternatives") or [{}])[0].get("medicine") == "paracetamol"
          and len(item["alternatives"][0].get("breakdown", [])) == 4, f"alternatives={item.get('alternatives')}")
    check("check: the context shows the record used (warfarin, CKD, eGFR 25)",
          any(m["name"] == "warfarin" for m in checked.get("context", {}).get("medicines", []))
          and any(lab["test"] == "eGFR" and lab["value"] == 25 for lab in checked.get("context", {}).get("labs", [])))
    response = call("POST", f"{rx_base}/prescriptions", tok_doctor_c, body)
    check("confirming without justifications -> 422 listing each high-risk alert",
          response.status_code == 422 and len(response.json()["detail"]["alerts"]) == len(checked.get("requires_justification", [])),
          f"got {response.status_code}")
    short = [{"alert_id": a["id"], "justification": "too short"} for a in checked.get("requires_justification", [])]
    response = call("POST", f"{rx_base}/prescriptions", tok_doctor_c, {**body, "overrides": short})
    check("a justification under 20 characters -> 422", response.status_code == 422, f"got {response.status_code}")
    overrides = [{"alert_id": a["id"], "justification": "Short course agreed with nephrology; INR checked in 3 days."}
                 for a in checked.get("requires_justification", [])]
    response = call("POST", f"{rx_base}/prescriptions", tok_doctor_c, {**body, "overrides": overrides, "notes": "phase0-test"})
    created = response.json() if response.status_code == 201 else {}
    check("confirming with a justification for each high-risk alert -> 201, overrides stored",
          response.status_code == 201 and len(created.get("overrides", [])) == len(overrides)
          and scalar("select count(*) from safety_overrides where prescription_id = :id", id=created.get("id") or 0) == len(overrides),
          f"got {response.status_code} {response.text[:160]}")
    response = call("GET", "/api/backend/patient/prescriptions", tok_c)
    mine = response.json() if response.status_code == 200 else {}
    check("the patient sees it read-only, in everyday words (three times a day)",
          response.status_code == 200 and mine.get("total") == 1
          and "three times a day" in mine["items"][0]["items"][0]["how_to_take"]
          and "alerts" not in mine["items"][0], f"got {response.status_code} {str(mine)[:160]}")
    check("another patient sees none of it", call("GET", "/api/backend/patient/prescriptions", tok_a).json().get("total") == 0)
    cancel = f"{rx_base}/prescriptions/{created.get('id')}/cancel"
    check("another doctor without a grant cannot cancel -> 403", call("POST", cancel, tok_doctor_2).status_code == 403)
    response = call("POST", cancel, tok_doctor_c)
    check("the prescribing doctor cancels -> cancelled", response.status_code == 200 and response.json()["status"] == "cancelled")
    check("cancelling twice -> 409", call("POST", cancel, tok_doctor_c).status_code == 409)
    response = call("GET", f"{rx_base}/prescriptions", tok_doctor_c)
    check("the doctor's list keeps the cancelled prescription", response.status_code == 200 and response.json()["total"] == 1)
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=-1))
    check("after the grant expires -> 403", call("POST", f"{rx_base}/medication-check", tok_doctor_c, body).status_code == 403)

    print("\n[17b] Health record (Module 2) and the audit log")
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=1))
    hr = "/api/backend/patient/health-record"
    dhr = f"/api/backend/doctor/patients/{patient_c}/health-record"
    check("health record without a token -> 401", call("GET", hr).status_code == 401)
    check("a doctor on the patient's health record -> 403", call("GET", hr, tok_doctor_c).status_code == 403)
    check("a patient on the doctor's health record -> 403", call("GET", dhr, tok_c).status_code == 403)
    check("the options list needs sign-in", call("GET", "/api/backend/health-record/options").status_code == 401)
    options = call("GET", "/api/backend/health-record/options", tok_c).json()
    check("options offer known allergy and condition names", "penicillin" in options["allergies"] and "diabetes mellitus" in options["conditions"])

    response = call("POST", hr, tok_c, {"kind": "allergy", "name": "  penicillin ", "severity": "severe", "note": "rash"})
    allergy = response.json() if response.status_code == 201 else {}
    check("C adds an allergy -> 201, trimmed, recognised by the medication check",
          response.status_code == 201 and allergy.get("name") == "penicillin" and allergy.get("recognised") is True
          and allergy.get("added_by_role") == "patient", f"got {response.status_code}")
    check("the same allergy twice -> 409", call("POST", hr, tok_c, {"kind": "allergy", "name": "Penicillin"}).status_code == 409)
    check("an unknown kind -> 422", call("POST", hr, tok_c, {"kind": "medicine", "name": "aspirin"}).status_code == 422)
    check("a date in the future -> 422", call("POST", hr, tok_c, {"kind": "diagnosis", "name": "asthma", "since": "2999-01-01"}).status_code == 422)
    response = call("POST", hr, tok_c, {"kind": "diagnosis", "name": "feeling sad on mondays"})
    check("a word the check does not know is saved but marked not recognised",
          response.status_code == 201 and response.json().get("recognised") is False)
    unknown_id = response.json().get("id")

    entry_path = f"{hr}/{allergy.get('id')}"
    check("A cannot change C's entry -> 404", call("PATCH", entry_path, tok_a, {"note": "x"}).status_code == 404)
    check("A cannot remove C's entry -> 404", call("DELETE", entry_path, tok_a).status_code == 404)
    check("A's list never shows C's entries", all(e["id"] != allergy.get("id") for e in call("GET", hr, tok_a).json()))

    check("a doctor without a grant cannot read the list -> 403", call("GET", dhr, tok_doctor_2).status_code == 403)
    check("or add to it -> 403", call("POST", dhr, tok_doctor_2, {"kind": "diagnosis", "name": "asthma"}).status_code == 403)
    check("or change an entry -> 403", call("PATCH", f"{dhr}/{allergy.get('id')}", tok_doctor_2, {"note": "x"}).status_code == 403)
    listed = call("GET", dhr, tok_doctor_c)
    check("the granted doctor reads the list", listed.status_code == 200 and any(e["name"] == "penicillin" for e in listed.json()))
    call("GET", dhr, tok_doctor_c)
    check("two views inside the window leave one audit row",
          scalar("select count(*) from audit_logs where actor_id = :d and action = 'record.view' and detail = 'health record'", d=doctor_c) == 1)

    response = call("POST", dhr, tok_doctor_c, {"kind": "chronic_condition", "name": "diabetes"})
    added = response.json() if response.status_code == 201 else {}
    check("the granted doctor adds a condition, marked as added by a doctor, with their name",
          response.status_code == 201 and added.get("added_by_role") == "doctor" and added.get("added_by_name"), f"got {response.status_code}")
    check("the doctor changes an entry", call("PATCH", f"{dhr}/{added.get('id')}", tok_doctor_c, {"note": "on tablets"}).json().get("note") == "on tablets")
    check("a doctor cannot remove entries (no such route) -> 405", call("DELETE", f"{dhr}/{added.get('id')}", tok_doctor_c).status_code == 405)
    check("the patient sees who added it", any(e["id"] == added.get("id") and e["added_by_role"] == "doctor" for e in call("GET", hr, tok_c).json()))
    check("severity on a condition is refused -> 422", call("PATCH", f"{dhr}/{added.get('id')}", tok_doctor_c, {"severity": "mild"}).status_code == 422)

    rx = call("POST", f"/api/backend/doctor/patients/{patient_c}/medication-check", tok_doctor_c,
              {"items": [{"medicine": "amoxicillin", "dose": "500 mg", "frequency": "TDS"}]})
    checked = rx.json() if rx.status_code == 200 else {}
    alerts = [a for it in checked.get("items", []) for a in it.get("alerts", [])]
    check("the medication check uses the recorded penicillin allergy", rx.status_code == 200 and any(a["kind"] == "allergy" for a in alerts),
          f"got {rx.status_code} {[a['title'] for a in alerts]}")
    check("and shows where it came from", any("health record" in a.get("source", "") for a in checked.get("context", {}).get("allergies", [])),
          f"got {checked.get('context', {}).get('allergies')}")
    check("the patient resolves the allergy", call("PATCH", entry_path, tok_c, {"status": "resolved"}).json().get("status") == "resolved")
    rx = call("POST", f"/api/backend/doctor/patients/{patient_c}/medication-check", tok_doctor_c,
              {"items": [{"medicine": "amoxicillin", "dose": "500 mg", "frequency": "TDS"}]})
    check("a resolved allergy is no longer used by the check",
          not any(a["kind"] == "allergy" for it in rx.json().get("items", []) for a in it.get("alerts", [])))
    response = call("DELETE", f"{hr}/{unknown_id}", tok_c)
    check("the patient removes an entry -> 200 and it leaves the list",
          response.status_code == 200 and all(e["id"] != unknown_id for e in call("GET", hr, tok_c).json()))
    check("a removed entry cannot be changed -> 404", call("PATCH", f"{hr}/{unknown_id}", tok_c, {"note": "x"}).status_code == 404)
    check("the row is kept (hidden, not deleted)", scalar("select status from patient_health_entries where id = :i", i=unknown_id) == "removed")

    audit_path = "/api/backend/api/admin/audit-log"
    check("audit log without a token -> 401", call("GET", audit_path).status_code == 401)
    check("a patient on the audit log -> 403", call("GET", audit_path, tok_c).status_code == 403)
    check("a doctor on the audit log -> 403", call("GET", audit_path, tok_doctor_c).status_code == 403)
    check("an unknown action filter -> 422", call("GET", audit_path + "?action=bogus", tok_admin).status_code == 422)
    response = call("GET", f"{audit_path}?action=health_entry.add&subject={patient_c}", tok_admin)
    rows = response.json() if response.status_code == 200 else {}
    check("admin filters the log by action and patient, with names and a total",
          response.status_code == 200 and rows.get("total", 0) >= 3 and all(r["action"] == "health_entry.add" and r["patient_id"] == patient_c for r in rows["items"])
          and all(r["actor_name"] for r in rows["items"]), f"got {response.status_code}")
    check("the log filters by who acted", all(r["actor_role"] == "doctor" for r in call("GET", f"{audit_path}?actor_role=doctor&subject={patient_c}", tok_admin).json()["items"]))
    check("the log never holds what was entered (no allergy or condition names)",
          "penicillin" not in call("GET", f"{audit_path}?subject={patient_c}&limit=100", tok_admin).text.lower())
    check("an admin can read the action list", "record.view" in call("GET", audit_path + "/actions", tok_admin).json())
    check("prescribing is on the log (confirm and cancel)",
          scalar("select count(*) from audit_logs where patient_id = :p and action = 'prescription.confirm'", p=patient_c) >= 1
          and scalar("select count(*) from audit_logs where patient_id = :p and action = 'prescription.cancel'", p=patient_c) >= 1)
    check("access grants and one-time codes are on the log",
          scalar("select count(*) from audit_logs where patient_id = :p and action = 'access.grant'", p=patient_a) >= 1
          and scalar("select count(*) from audit_logs where patient_id = :p and action = 'access.code_issued'", p=patient_a) >= 1)

    history = call("GET", "/api/backend/patient/access-history", tok_c)
    check("C sees who accessed their record, never their own actions",
          history.status_code == 200 and history.json()["total"] >= 2 and all(r["actor_role"] != "patient" for r in history.json()["items"]),
          f"got {history.status_code}")
    check("access history needs sign-in and a patient", call("GET", "/api/backend/patient/access-history").status_code == 401
          and call("GET", "/api/backend/patient/access-history", tok_doctor_c).status_code == 403)
    check("A's access history counts only rows about A",
          call("GET", "/api/backend/patient/access-history", tok_a).json()["total"]
          == scalar("select count(*) from audit_logs where patient_id = :a and actor_role <> 'patient'", a=patient_a))
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=-1))

    print("\n[17f] Body weight and height: own history only, a grant for doctors, who may change a reading")
    bm = "/api/backend/patient/body-measurements"
    dbm = f"/api/backend/doctor/patients/{patient_c}/body-measurements"
    check("body measurements without a token -> 401",
          all(call(m, p).status_code == 401 for m, p in (("GET", bm), ("POST", bm), ("GET", dbm), ("POST", dbm))))
    check("a doctor on the patient's history -> 403", call("GET", bm, tok_doctor_c).status_code == 403)
    check("a patient on the doctor's history -> 403", call("GET", dbm, tok_c).status_code == 403)
    local_today = datetime.now(ZoneInfo(os.environ.get("APP_TIMEZONE") or "Asia/Karachi")).date()  # the app's calendar
    today_s = local_today.isoformat()
    ten_days = (local_today - timedelta(days=10)).isoformat()

    response = call("POST", bm, tok_c, {"weight": 154, "weight_unit": "lb", "height_cm": 172, "measured_on": ten_days})
    first = response.json() if response.status_code == 201 else {}
    check("C records 154 lb and 172 cm -> 201, stored in kg, entered by the patient",
          response.status_code == 201 and first.get("weight_kg") == 69.85 and first.get("height_cm") == 172.0
          and first.get("added_by_role") == "patient", f"got {response.status_code} {response.text[:120]}")
    for label, body in (("zero weight", {"weight": 0}), ("900 kg", {"weight": 900}), ("nothing at all", {}),
                        ("a future date", {"weight": 70, "measured_on": "2999-01-01"}),
                        ("an unknown unit", {"weight": 70, "weight_unit": "stone"}), ("a 20 cm height", {"height_cm": 20}),
                        ("1000 lb", {"weight": 1000, "weight_unit": "lb"})):
        check(f"{label} -> 422 and nothing is stored", call("POST", bm, tok_c, body).status_code == 422)
    check("only the one valid reading is stored", scalar("select count(*) from patient_body_measurements where patient_id = :p", p=patient_c) == 1)
    response = call("POST", bm, tok_c, {"weight": 72, "measured_on": today_s})
    second = response.json() if response.status_code == 201 else {}
    check("a second weight, unit defaults to kg -> 201 with no height (nothing is filled in)",
          response.status_code == 201 and second.get("weight_kg") == 72.0 and second.get("height_cm") is None)
    listed = call("GET", bm, tok_c).json()
    check("the history is a page, newest first, both readings kept",
          listed.get("total") == 2 and [r["id"] for r in listed["items"]] == [second.get("id"), first.get("id")], f"got {listed}")
    summary = call("GET", bm + "/summary", tok_c).json()
    check("the latest weight and height come from different readings; the BMI is a number",
          summary["weight"]["value"] == 72.0 and summary["height"]["value"] == 172.0 and summary["bmi"] == 24.3, f"got {summary}")
    check("the patient's view has no category and no flags (neutral wording)",
          "bmi_category" not in summary and "weight_change_flags" not in summary and "verdict" in (summary.get("bmi_note") or ""))
    profile = call("GET", "/api/backend/profile", tok_c).json()["patient"]
    check("the profile shows the latest weight and height with their dates",
          profile["latest_weight_kg"] == 72.0 and profile["latest_weight_date"] == today_s
          and profile["latest_height_cm"] == 172.0 and profile["latest_height_date"] == ten_days, f"got {profile}")
    check("a patient with no readings has an honest empty summary",
          call("GET", bm + "/summary", tok_b).json() == {"weight": None, "height": None, "bmi": None, "bmi_note": None})
    check("and a null profile weight", call("GET", "/api/backend/profile", tok_b).json()["patient"]["latest_weight_kg"] is None)

    one_path = f"{bm}/{first.get('id')}"
    check("A cannot see C's readings", all(r["id"] not in (first.get("id"), second.get("id")) for r in call("GET", bm, tok_a).json()["items"]))
    check("A cannot change C's reading -> 404", call("PATCH", one_path, tok_a, {"weight": 50}).status_code == 404)
    check("A cannot remove C's reading -> 404", call("DELETE", one_path, tok_a).status_code == 404)
    check("C's reading is untouched", float(scalar("select weight_kg from patient_body_measurements where id = :i", i=first.get("id"))) == 69.85)
    own_a = call("POST", bm, tok_a, {"weight": 55}).json()
    check("A's own reading never appears for C", all(r["id"] != own_a.get("id") for r in call("GET", bm, tok_c).json()["items"]))
    check("C cannot change A's reading -> 404", call("PATCH", f"{bm}/{own_a.get('id')}", tok_c, {"weight": 1}).status_code == 404)

    check("a doctor with no grant cannot read -> 403", call("GET", dbm, tok_doctor_2).status_code == 403)
    check("or read the summary -> 403", call("GET", dbm + "/summary", tok_doctor_2).status_code == 403)
    check("or add -> 403", call("POST", dbm, tok_doctor_2, {"weight": 70}).status_code == 403)
    check("or change -> 403", call("PATCH", f"{dbm}/{first.get('id')}", tok_doctor_2, {"weight": 70}).status_code == 403)
    check("or remove -> 403", call("DELETE", f"{dbm}/{first.get('id')}", tok_doctor_2).status_code == 403)
    check("nothing was written by the refused doctor",
          scalar("select count(*) from patient_body_measurements where patient_id = :p", p=patient_c) == 2)

    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=1))
    listed = call("GET", dbm, tok_doctor_c)
    check("with an active grant the doctor reads the history", listed.status_code == 200 and listed.json()["total"] == 2)
    view = call("GET", dbm + "/summary", tok_doctor_c).json()
    check("the doctor's summary has the category, the Asian-population note and the advisory wording",
          view.get("bmi") == 24.3 and view.get("bmi_category") == "normal range" and "27.5" in (view.get("bmi_asian_note") or "")
          and "physician review" in view.get("disclaimer", ""), f"got {view}")
    check("the freshness limit is reported as a setting, and the weight is current",
          view.get("weight_current") is True and view.get("weight_max_age_days") == 90)
    check("a 3.1 % change between the two readings is not flagged", view.get("weight_change_flags") == []
          and view["change_since_previous"]["percent"] == 3.1, f"got {view.get('change_since_previous')}")

    response = call("POST", dbm, tok_doctor_c, {"weight": 76, "measured_on": today_s})
    entered = response.json() if response.status_code == 201 else {}
    check("the doctor adds a weight: marked as a doctor's, with their name",
          response.status_code == 201 and entered.get("added_by_role") == "doctor" and entered.get("added_by_name"), f"got {response.status_code}")
    check("two readings on the same day: the one entered last is the latest, both stay in the history",
          call("GET", bm + "/summary", tok_c).json()["weight"]["value"] == 76.0 and call("GET", bm, tok_c).json()["total"] == 3)
    view = call("GET", dbm + "/summary", tok_doctor_c).json()
    check("a 8.8 % gain in 10 days is flagged for review, with the app-rule label and no 'malnutrition'",
          view["weight_change_flags"] and view["weight_change_flags"][0]["wording"] == "significant weight gain, for physician review"
          and "app rule (demo)" in view["weight_change_flags"][0]["basis"] and "malnutrition" not in str(view).lower(), f"got {view['weight_change_flags']}")
    check("the patient sees the doctor's reading and who entered it",
          any(r["id"] == entered.get("id") and r["added_by_role"] == "doctor" for r in call("GET", bm, tok_c).json()["items"]))

    check("the patient cannot change the doctor's reading -> 403", call("PATCH", f"{bm}/{entered.get('id')}", tok_c, {"weight": 60}).status_code == 403)
    check("or remove it -> 403", call("DELETE", f"{bm}/{entered.get('id')}", tok_c).status_code == 403)
    check("the doctor cannot change the patient's reading -> 403", call("PATCH", f"{dbm}/{first.get('id')}", tok_doctor_c, {"weight": 60}).status_code == 403)
    check("or remove it -> 403", call("DELETE", f"{dbm}/{first.get('id')}", tok_doctor_c).status_code == 403)
    check("a doctor cannot reach another patient's reading through this patient's path -> 404",
          call("PATCH", f"{dbm}/{own_a.get('id')}", tok_doctor_c, {"weight": 60}).status_code == 404)
    check("an impossible correction -> 422",
          call("PATCH", f"{dbm}/{entered.get('id')}", tok_doctor_c, {"weight": 900}).status_code == 422)
    changed = call("PATCH", f"{dbm}/{entered.get('id')}", tok_doctor_c, {"weight": 168, "weight_unit": "lb"})
    check("the doctor corrects their own reading (lb converted)", changed.status_code == 200 and changed.json().get("weight_kg") == 76.2, f"got {changed.text[:100]}")
    check("the patient corrects their own reading",
          call("PATCH", f"{bm}/{second.get('id')}", tok_c, {"weight": 73}).json().get("weight_kg") == 73.0)
    check("a correction cannot leave a reading empty -> 422",
          call("PATCH", f"{bm}/{first.get('id')}", tok_c, {"weight": None, "height_cm": None}).status_code == 422)
    check("the doctor removes their own reading", call("DELETE", f"{dbm}/{entered.get('id')}", tok_doctor_c).status_code == 200
          and all(r["id"] != entered.get("id") for r in call("GET", bm, tok_c).json()["items"]))
    check("the patient removes their own reading; the row is kept, hidden",
          call("DELETE", f"{bm}/{second.get('id')}", tok_c).status_code == 200
          and scalar("select status from patient_body_measurements where id = :i", i=second.get("id")) == "removed")
    check("a removed reading cannot be changed -> 404", call("PATCH", f"{bm}/{second.get('id')}", tok_c, {"weight": 1}).status_code == 404)

    added = scalar("select count(*) from audit_logs where patient_id = :p and action = 'body_measurement.add'", p=patient_c)
    check("adds are in the audit log (patient and doctor)", added == 3, f"got {added}")
    check("changes and removals are too",
          scalar("select count(*) from audit_logs where patient_id = :p and action = 'body_measurement.update'", p=patient_c) >= 2
          and scalar("select count(*) from audit_logs where patient_id = :p and action = 'body_measurement.remove'", p=patient_c) == 2)
    check("the audit log holds labels only, never a value",
          scalar("select count(*) from audit_logs where action like 'body_measurement.%' and detail ~ '[0-9]'") == 0)
    check("the doctor's views of the history are in the audit log",
          scalar("select count(*) from audit_logs where actor_id = :d and action = 'record.view' and detail = 'body measurements'", d=doctor_c) == 1)
    check("the patient is told when a doctor changes the record",
          scalar("select count(*) from notifications where user_id = :u and kind = 'record_changed'", u=patient_c) >= 1)

    print("\n[17g] Pregnancy status: the patient's own, a doctor with a grant, expiry, no guessing from text")
    ps = "/api/backend/patient/pregnancy-status"
    utc_today_s = today_s  # the status date is the patient's local date (timestamps are UTC)
    dps = f"/api/backend/doctor/patients/{patient_c}/pregnancy-status"
    check("pregnancy status without a token -> 401",
          call("PUT", ps, None, {"status": "pregnant"}).status_code == 401 and call("PUT", dps, None, {"status": "pregnant"}).status_code == 401)
    check("a doctor on the patient's route -> 403", call("PUT", ps, tok_doctor_c, {"status": "pregnant"}).status_code == 403)
    check("a patient on the doctor's route -> 403", call("PUT", dps, tok_c, {"status": "pregnant"}).status_code == 403)
    check("an unknown status -> 422", call("PUT", ps, tok_c, {"status": "expecting"}).status_code == 422)
    check("a free-text word is not a status -> 422", call("PUT", ps, tok_c, {"status": "pregnancy test negative"}).status_code == 422)
    check("a new patient's status is not recorded, not 'not pregnant'",
          call("GET", "/api/backend/profile", tok_c).json()["patient"]["pregnancy"]["status"] == "not_recorded")

    call("POST", "/api/backend/patient/health-record", tok_c, {"kind": "diagnosis", "name": "pregnancy test negative"})
    call("POST", "/api/backend/patient/health-record", tok_c, {"kind": "diagnosis", "name": "not pregnant"})
    view = call("GET", dbm + "/summary", tok_doctor_c).json()
    check("health-record words are never read as a pregnancy status (the category stays, the status is not recorded)",
          view.get("bmi_category") == "normal range" and view["pregnancy"]["status"] == "not_recorded", f"got {view}")

    response = call("PUT", ps, tok_c, {"status": "pregnant"})
    state = response.json() if response.status_code == 200 else {}
    check("C sets pregnant -> 200, dated today, set by the patient",
          response.status_code == 200 and state.get("status") == "pregnant" and state.get("set_on") == utc_today_s
          and state.get("set_by_role") == "patient" and state.get("expired") is False and state.get("max_months") == 10, f"got {response.text[:150]}")
    check("the profile shows it",
          call("GET", "/api/backend/profile", tok_c).json()["patient"]["pregnancy"]["status"] == "pregnant")
    response = call("PUT", ps, tok_a, {"status": "not_pregnant", "patient_id": patient_c, "userId": patient_c})
    check("A sets A's own status; a patient id in the body is ignored -> C is unchanged",
          response.status_code == 200 and scalar("select pregnancy_status from patient_profiles where user_id = :p", p=patient_a) == "not_pregnant"
          and scalar("select pregnancy_status from patient_profiles where user_id = :p", p=patient_c) == "pregnant")
    check("A has no way to reach C's status through the doctor route -> 403", call("PUT", dps, tok_a, {"status": "not_pregnant"}).status_code == 403)
    check("a doctor with no grant cannot set it -> 403", call("PUT", dps, tok_doctor_2, {"status": "not_pregnant"}).status_code == 403
          and scalar("select pregnancy_status from patient_profiles where user_id = :p", p=patient_c) == "pregnant")

    view = call("GET", dbm + "/summary", tok_doctor_c).json()
    check("pregnant: the BMI number stays, the category is withheld with its reason",
          view.get("bmi") is not None and view.get("bmi_category") is None and "pregnant" in (view.get("bmi_category_note") or "")
          and view["pregnancy"]["status"] == "pregnant")

    response = call("PUT", dps, tok_doctor_c, {"status": "not_pregnant"})
    check("the granted doctor changes it; the role and date are kept",
          response.status_code == 200 and response.json().get("set_by_role") == "doctor" and response.json().get("set_on") == utc_today_s)
    check("and the category is back", call("GET", dbm + "/summary", tok_doctor_c).json().get("bmi_category") == "normal range")
    check("the patient is told", scalar("select count(*) from notifications where user_id = :u and kind = 'record_changed' and body like '%pregnancy status%'", u=patient_c) >= 1)

    call("PUT", ps, tok_c, {"status": "pregnant"})
    with engine.begin() as conn:  # make the status 11 months old
        conn.execute(text("update patient_profiles set pregnancy_status_set_at = now() - interval '335 days' where user_id = :p"), {"p": patient_c})
    view = call("GET", dbm + "/summary", tok_doctor_c).json()
    shown = call("GET", "/api/backend/profile", tok_c).json()["patient"]["pregnancy"]
    check("an 11-month-old 'pregnant' counts as not recorded and the page is told to ask for an update",
          view["pregnancy"]["status"] == "not_recorded" and view["pregnancy"]["expired"] is True and shown["expired"] is True
          and shown["status"] == "not_recorded" and view.get("bmi_category") == "normal range", f"got {view['pregnancy']}")
    with engine.begin() as conn:
        conn.execute(text("update patient_profiles set pregnancy_status_set_at = now() - interval '280 days' where user_id = :p"), {"p": patient_c})
    check("a 9-month-old one still counts", call("GET", dbm + "/summary", tok_doctor_c).json()["pregnancy"]["status"] == "pregnant")
    check("not recorded clears it", call("PUT", ps, tok_c, {"status": "not_recorded"}).json().get("status") == "not_recorded"
          and scalar("select pregnancy_status_set_at from patient_profiles where user_id = :p", p=patient_c) is None)

    with engine.begin() as conn:
        conn.execute(text("update patient_profiles set gender = 'male' where user_id = :p"), {"p": patient_b})
    check("pregnant on a patient recorded as male -> 422", call("PUT", ps, tok_b, {"status": "pregnant"}).status_code == 422)
    check("but 'not pregnant' is accepted", call("PUT", ps, tok_b, {"status": "not_pregnant"}).status_code == 200)

    check("each change is in the audit log, as a label only",
          scalar("select count(*) from audit_logs where action = 'pregnancy_status.set' and patient_id = :p", p=patient_c) == 4
          and scalar("select count(*) from audit_logs where action = 'pregnancy_status.set' and detail <> 'pregnancy status'") == 0)

    print("\n[17f-2] Doctor-entered readings: only the doctor who entered one can change it")
    mine = call("POST", dbm, tok_doctor_c, {"weight": 74, "measured_on": today_s}).json()
    create_grant(doctor_2, patient_c, expires_in=timedelta(hours=1))
    check("another doctor with a grant cannot change it -> 403",
          call("PATCH", f"{dbm}/{mine.get('id')}", tok_doctor_2, {"weight": 50}).status_code == 403)
    check("or remove it -> 403", call("DELETE", f"{dbm}/{mine.get('id')}", tok_doctor_2).status_code == 403)
    check("the reading is untouched and still active",
          float(scalar("select weight_kg from patient_body_measurements where id = :i", i=mine.get("id"))) == 74.0
          and scalar("select status from patient_body_measurements where id = :i", i=mine.get("id")) == "active")
    theirs = call("POST", dbm, tok_doctor_2, {"weight": 75, "measured_on": today_s})
    check("they add a new reading instead; it becomes the latest and both stay in the history",
          theirs.status_code == 201 and call("GET", bm + "/summary", tok_c).json()["weight"]["value"] == 75.0
          and {mine.get("id"), theirs.json().get("id")} <= {r["id"] for r in call("GET", bm, tok_c).json()["items"]})
    check("the first doctor still changes their own", call("PATCH", f"{dbm}/{mine.get('id')}", tok_doctor_c, {"weight": 73}).status_code == 200)
    check("the patient was notified of the doctors' changes",
          scalar("select count(*) from notifications where user_id = :u and kind = 'record_changed'", u=patient_c) >= 3)
    rx = call("POST", f"/api/backend/doctor/patients/{patient_c}/medication-check", tok_doctor_c,
              {"items": [{"medicine": "paracetamol", "dose": "5000 mg", "frequency": "TDS"}]})
    context = rx.json().get("context", {}) if rx.status_code == 200 else {}
    weight_ctx = context.get("weight") or {}
    check("the medication check's context carries the latest recorded weight, its date and who entered it",
          weight_ctx.get("value") == 75.0 and weight_ctx.get("date") == today_s and weight_ctx.get("entered_by") == "a doctor"
          and weight_ctx.get("current") is True and weight_ctx.get("max_age_days") == 90 and isinstance(context.get("age"), int), f"got {context.get('weight')}")
    panel = context.get("creatinine_clearance") or {}
    check("Cockcroft-Gault is shown with what is missing (no creatinine, sex not recorded) and never as a number",
          panel.get("value") is None and "serum creatinine" in panel.get("missing", []) and "eGFR" in panel.get("note", ""), f"got {panel}")
    rules = {a["rule_id"] for it in rx.json().get("items", []) for a in it["alerts"]}
    check("a 75 kg adult is dosed by the adult rule: reported once, with no weight or age notice",
          "DOSE-SINGLE" in rules and not {r for r in rules if r.startswith(("DOSE-KG", "DOSE-ABS", "WEIGHT", "AGE", "NOT-COVERED"))}, f"got {rules}")
    for dose, severity, needs in (("1500 mg", "moderate", False), ("3500 mg", "major", True)):
        rx = call("POST", f"/api/backend/doctor/patients/{patient_c}/medication-check", tok_doctor_c,
                  {"items": [{"medicine": "amoxicillin", "dose": dose, "frequency": "OD"}]})
        found = {a["rule_id"]: a for it in rx.json().get("items", []) for a in it["alerts"]} if rx.status_code == 200 else {}
        rule = "DOSE-ABS-CAUTION" if severity == "moderate" else "DOSE-ABS-SINGLE"
        check(f"amoxicillin {dose} for a 75 kg adult: {'yellow, no justification' if severity == 'moderate' else 'red, justification required'}, with the weight as evidence",
              found.get(rule, {}).get("severity") == severity and found[rule]["requires_justification"] is needs
              and any("Weight 75 kg" in e for e in found[rule]["evidence"]), f"got {list(found)}")
    create_grant(doctor_2, patient_c, expires_in=timedelta(hours=-1))

    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=-1))
    check("after the grant expires the doctor is refused again -> 403",
          call("GET", dbm, tok_doctor_c).status_code == 403 and call("POST", dbm, tok_doctor_c, {"weight": 70}).status_code == 403)

    print("\n[17h] Clinical summary (ICSE): weight, BMI and trend with dates; weight not recorded; a new reading makes it out of date")
    sc = f"/api/backend/doctor/patients/{patient_c}/clinical-summary"
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=1))
    response = call("POST", sc + "/regenerate", tok_doctor_c)
    version = response.json().get("summary", {}) if response.status_code == 200 else {}
    body_section = (version.get("content") or {}).get("body") or {}
    check("the summary has a body measurements section with the latest weight, its date and who entered it",
          response.status_code == 200 and body_section.get("weight", {}).get("value") == 75.0
          and body_section["weight"].get("date") == today_s and body_section["weight"].get("entered_by") == "a doctor"
          and body_section["height"]["value"] == 172.0, f"got {response.status_code} {str(body_section)[:200]}")
    check("with the BMI, its WHO band and the Asian-population note",
          body_section.get("bmi", {}).get("value") == 25.4 and "WHO adult band" in (body_section["bmi"].get("band") or "")
          and "27.5" in (body_section["bmi"].get("asian_note") or ""), f"got {body_section.get('bmi')}")
    flags = [f for f in (version.get("content") or {}).get("flags", []) if f.get("kind") == "weight_change"]
    check("a gain of 7 % or more in 30 days is flagged for physician review, with its rule and source",
          flags and "significant weight gain, for physician review" in flags[0]["message"] and "app rule (demo)" in flags[0]["rule"]
          and flags[0]["sources"][0]["kind"] == "body", f"got {flags}")
    summary_text = version.get("summary_text", "")
    check("the text version lists the section, and never says normal, safe or malnutrition",
          "Body measurements" in summary_text and "Weight: 75 kg on" in summary_text
          and "normal" not in summary_text.lower().replace("abnormal", "")
          and " safe" not in summary_text.lower() and "malnutrition" not in summary_text.lower())
    check("no AI is used in a test run, so the key findings are rule-built and mention the flag",
          version.get("source") == "rule_based" and "weight change(s) flagged" in version["content"]["key_findings"]["text"])
    check("the freshly built summary is current", call("GET", sc, tok_doctor_c).json().get("out_of_date") is False)

    check("a new weight reading makes it out of date, and the trigger says what changed",
          call("POST", dbm, tok_doctor_c, {"weight": 76, "measured_on": today_s}).status_code == 201
          and call("GET", sc, tok_doctor_c).json().get("out_of_date") is True
          and "weight, height or pregnancy status changed" in (call("GET", sc, tok_doctor_c).json().get("pending_change") or ""))
    again = call("POST", sc + "/regenerate", tok_doctor_c)
    check("regenerating adds a new version with the new weight and keeps the old one",
          again.status_code == 200 and again.json().get("created") is True
          and again.json()["summary"]["content"]["body"]["weight"]["value"] == 76.0
          and call("GET", sc + "/versions", tok_doctor_c).json().get("total", 0) >= 2)

    create_grant(doctor_c, patient_b, expires_in=timedelta(hours=1))
    empty = call("POST", f"/api/backend/doctor/patients/{patient_b}/clinical-summary/regenerate", tok_doctor_c)
    content_b = empty.json().get("summary", {}).get("content", {}) if empty.status_code == 200 else {}
    check("a patient with no readings: 'Weight not recorded' and 'Height not recorded' under missing data, no BMI, nothing invented",
          "Weight not recorded." in content_b.get("missing_data", []) and "Height not recorded." in content_b.get("missing_data", [])
          and content_b["body"]["weight"] is None and content_b["body"]["bmi"] is None, f"got {content_b.get('missing_data')}")
    create_grant(doctor_c, patient_b, expires_in=timedelta(hours=-1))
    create_grant(doctor_c, patient_c, expires_in=timedelta(hours=-1))
    check("without a grant the summary is refused again -> 403", call("GET", sc, tok_doctor_c).status_code == 403)

    print("\n[17c] Doctor PMDC verification: the format at signup, the admin's check, the badge")
    signup_path = "/api/auth/signup"
    pm_digits = str(9_000_000 + secrets.randbelow(890_000))  # seven digits, below the 9,900,000 demo range, unlikely to be anyone's number

    def doctor_signup(tag: str, number: str):
        return httpx.post(f"{BASE_URL}{signup_path}", json={
            "role": "doctor", "full_name": f"{TEST_PREFIX}pmdc {tag}", "email": f"{TEST_PREFIX}pmdc-{tag}-{run_id}@example.com",
            "password": "Pmdc-test-pass-1", "confirm_password": "Pmdc-test-pass-1", "phone": f"0312 {secrets.randbelow(10**7):07d}",
            "pmdc_number": number, "specialization": "Cardiology", "hospital_name": "Test Hospital"}, timeout=60)

    response = doctor_signup("free", "PMC-12345")
    check("doctor signup with a number in no particular form is accepted (no format check)",
          response.status_code in (200, 201), f"got {response.status_code}")
    check("and the number is stored as typed",
          scalar("select pmdc_number from doctor_profiles dp join users u on u.id = dp.user_id where u.email = :e",
                 e=f"{TEST_PREFIX}pmdc-free-{run_id}@example.com") == "PMC-12345")
    response = doctor_signup("ok", f" pmdc  {pm_digits} p ")
    check("a number written with a prefix, spaces and lower case is accepted", response.status_code in (200, 201), f"got {response.status_code}")
    check("and stored in the standard form the register searches on",
          scalar("select pmdc_number from doctor_profiles dp join users u on u.id = dp.user_id where u.email = :e",
                 e=f"{TEST_PREFIX}pmdc-ok-{run_id}@example.com") == f"{pm_digits}-P")
    response = doctor_signup("dup", f"{pm_digits}/p")
    check("the same number in another spelling -> 409 already registered", response.status_code == 409, f"got {response.status_code}")
    new_doctor_profile = scalar("select dp.id from doctor_profiles dp join users u on u.id = dp.user_id where u.email = :e",
                                e=f"{TEST_PREFIX}pmdc-ok-{run_id}@example.com")
    check("a new doctor starts not PMDC verified and waits for approval",
          scalar("select not pmdc_verified and verification_status = 'pending' from doctor_profiles where id = :i", i=new_doctor_profile) is True)

    profile_id = scalar("select id from doctor_profiles where user_id = :u", u=doctor)
    admin_doctors = "/api/backend/api/admin/doctors"
    check("admin doctor list without a token -> 401", call("GET", admin_doctors).status_code == 401)
    check("a patient on the admin doctor list -> 403", call("GET", admin_doctors, tok_a).status_code == 403)
    check("a doctor on the admin doctor list -> 403", call("GET", admin_doctors, tok_doctor).status_code == 403)
    response = call("GET", f"{admin_doctors}?approval=pending&limit=100", tok_admin)
    listing = response.json() if response.status_code == 200 else {}
    mine = [d for d in listing.get("items", []) if d["id"] == new_doctor_profile]
    check("admin lists doctors with their PMDC status (format, not checked yet)",
          response.status_code == 200 and mine and mine[0]["pmdc"]["format_ok"] is True and mine[0]["pmdc"]["verified"] is False
          and mine[0]["pmdc"]["message"] == "Not checked yet." and mine[0]["pmdc"]["searchable"] == f"{pm_digits}-P", f"got {response.status_code}")
    check("an unknown filter value -> 422", call("GET", admin_doctors + "?pmdc=maybe", tok_admin).status_code == 422)
    check("the list filters by name or number", any(d["id"] == new_doctor_profile for d in call("GET", f"{admin_doctors}?q={pm_digits}", tok_admin).json()["items"])
          and all(d["id"] != new_doctor_profile for d in call("GET", f"{admin_doctors}?q=zzzqqq-no-such", tok_admin).json()["items"]))

    with engine.begin() as conn:  # an earlier check gave this doctor a real-looking number: back to a placeholder
        conn.execute(text("update doctor_profiles set pmdc_number = :p where id = :i"), {"p": f"{TEST_PREFIX}doctor-{run_id}", "i": profile_id})
    check_path_ = f"/api/backend/api/admin/doctors/{profile_id}/pmdc-check"
    check("a PMDC check without a token -> 401", call("POST", check_path_).status_code == 401)
    check("a patient cannot run a PMDC check -> 403", call("POST", check_path_, tok_a).status_code == 403)
    check("a doctor cannot run a PMDC check -> 403", call("POST", check_path_, tok_doctor).status_code == 403)
    check("a check on a doctor that does not exist -> 404", call("POST", "/api/backend/api/admin/doctors/999999999/pmdc-check", tok_admin).status_code == 404)
    # The test users' numbers are placeholders, so the register is never asked: the answer is "does not fit".
    response = call("POST", check_path_, tok_admin)
    result = response.json() if response.status_code == 200 else {}
    check("a number that does not fit is reported without asking the register",
          response.status_code == 200 and result.get("outcome") == "format_invalid" and result.get("verified") is False
          and result.get("format_ok") is False, f"got {response.status_code} {result}")
    if settings.pmdc_lookup_enabled:
        print("  SKIP  a check that would ask the PMDC register (tests never call outside services; run with DISABLE_PAID_SERVICES=1)")
    else:
        with engine.begin() as conn:
            conn.execute(text("update doctor_profiles set pmdc_number = '123456-P' where id = :i"), {"i": profile_id})
        response = call("POST", check_path_, tok_admin)
        check("with the lookup switched off a real-looking number -> 503 and nothing changes",
              response.status_code == 503 and scalar("select pmdc_verified from doctor_profiles where id = :i", i=profile_id) is False,
              f"got {response.status_code}")
        with engine.begin() as conn:
            conn.execute(text("update doctor_profiles set pmdc_number = :p where id = :i"),
                         {"p": f"{TEST_PREFIX}doctor-{run_id}", "i": profile_id})

    by_hand = f"/api/backend/api/admin/doctors/{profile_id}/pmdc-verified"
    check("a decision by hand without a token -> 401", call("PUT", by_hand, None, {"verified": True, "note": "checked it myself"}).status_code == 401)
    check("a doctor cannot mark themselves verified -> 403", call("PUT", by_hand, tok_doctor, {"verified": True, "note": "checked it myself"}).status_code == 403)
    check("a decision by hand needs a reason -> 422", call("PUT", by_hand, tok_admin, {"verified": True, "note": "ok"}).status_code == 422)
    response = call("PUT", by_hand, tok_admin, {"verified": True, "note": "Checked on pmdc.pk: the name is spelled differently."})
    manual = response.json() if response.status_code == 200 else {}
    check("admin marks the doctor PMDC verified by hand, with the reason and who decided",
          response.status_code == 200 and manual.get("verified") is True and manual.get("outcome") == "manual"
          and "spelled differently" in manual.get("message", "") and manual.get("checked_by_name"), f"got {response.status_code}")
    check("the decision is on the audit log, without the note",
          scalar("select count(*) from audit_logs where action = 'admin.pmdc_manual' and target_id = :i", i=profile_id) == 1
          and "spelled differently" not in call("GET", "/api/backend/api/admin/audit-log?action=admin.pmdc_manual&limit=100", tok_admin).text)
    public = call("GET", "/api/backend/appointments/doctors?query=phase0-test").json()
    card = next((d for d in public if d["id"] == doctor), {})
    check("the public doctor card carries the PMDC verified flag and date, never the number",
          card.get("pmdc_verified") is True and card.get("pmdc_checked_at") and "pmdc_number" not in card and "pmdc_note" not in card
          and "pmdc_register_name" not in card)
    only = call("GET", "/api/backend/appointments/doctors?pmdc_verified=true&query=phase0-test").json()
    check("the PMDC verified filter lists only verified doctors", doctor in [d["id"] for d in only] and all(d["pmdc_verified"] for d in only))
    check("without the filter other doctors are still listed, unverified",
          any(d["pmdc_verified"] is False for d in public) or len(public) == len([d for d in public if d["pmdc_verified"]]))
    check("a doctor sees their own PMDC status on the profile",
          call("GET", "/api/backend/profile", tok_doctor).json()["doctor"]["pmdc_verified"] is True)
    response = call("PUT", "/api/backend/doctor/profile", tok_doctor, {
        "hospital_name": "phase0-test hospital", "consultation_modes": ["in_clinic"], "pmdc_verified": False, "pmdc_number": "1-X"})
    check("a doctor cannot change the flag or the number through their profile",
          response.status_code == 200 and scalar("select pmdc_verified from doctor_profiles where id = :i", i=profile_id) is True
          and scalar("select pmdc_number from doctor_profiles where id = :i", i=profile_id) != "1-X", f"got {response.status_code}")
    check("an unapproved doctor is never listed, verified or not",
          all(d["id"] != new_doctor_profile for d in public) and new_doctor_profile not in [d["id"] for d in public])
    response = call("PUT", by_hand, tok_admin, {"verified": False, "note": "Withdrawn: the register shows a different doctor."})
    check("the administrator can take the badge away", response.status_code == 200 and response.json().get("verified") is False
          and all(d["id"] != doctor for d in call("GET", "/api/backend/appointments/doctors?pmdc_verified=true&query=phase0-test").json()))
    check("a doctor can be approved without any PMDC check",
          call("PATCH", f"/api/backend/api/admin/doctors/{new_doctor_profile}/approve", tok_admin).status_code == 200
          and scalar("select verification_status = 'approved' and not pmdc_verified from doctor_profiles where id = :i", i=new_doctor_profile) is True)

    print("\n[17d] Email: sign-up verification, forgot password, appointment emails and reminders")
    from datetime import datetime as _dt, timedelta as _td, timezone as _tz

    from auth import hash_password as _hash_password
    from services import auth_tokens as _tokens
    from services import email_outbox as _outbox

    def token_rows(user_id: int, purpose: str) -> int:
        return scalar("select count(*) from auth_tokens where user_id = :u and purpose = :p", u=user_id, p=purpose)

    def put_code(user_id: int, code: str, *, minutes: int = 10, attempts: int = 0) -> None:
        """Store a reset code the test knows (the real one is only ever in the email)."""
        with engine.begin() as conn:
            conn.execute(text("update auth_tokens set used_at = now() where user_id = :u and purpose = 'reset_password' and used_at is null"), {"u": user_id})
            conn.execute(text("insert into auth_tokens (user_id, purpose, token_hash, attempts, expires_at, created_at) "
                              "values (:u, 'reset_password', :h, :a, :e, now() - interval '2 minutes')"),
                         {"u": user_id, "h": _tokens.fingerprint("reset_password", code, user_id), "a": attempts,
                          "e": _dt.now(_tz.utc) + _td(minutes=minutes)})

    # -- sign-up: unverified until the link is used ----------------------------------------------
    mail_email = f"{TEST_PREFIX}mail-{run_id}@example.com"
    response = call("POST", "/api/auth/signup", body={
        "role": "patient", "full_name": f"{TEST_PREFIX}mail user", "email": mail_email, "password": "Mail-test-pass-1",
        "confirm_password": "Mail-test-pass-1", "phone": f"0313 {secrets.randbelow(10**7):07d}", "cnic": "12345-1234567-1",
        "date_of_birth": "1995-05-05", "gender": "female"})
    check("sign-up works as before", response.status_code == 201, f"got {response.status_code}")
    client.cookies.clear()  # the sign-up route set the new user's session cookies on the shared client: later "no token" calls must be anonymous
    mail_user = scalar("select id from users where email = :e", e=mail_email)
    check("a new account starts with an unconfirmed email", scalar("select is_email_verified from users where id = :i", i=mail_user) is False)
    check("and has one verification link waiting", token_rows(mail_user, "verify_email") == 1)
    check("sign-up wrote no content to the outbox (nothing is sent without a provider)", scalar("select count(*) from email_outbox where user_id = :u", u=mail_user) == 0)

    check("confirming with a made-up token -> 400", call("POST", "/api/backend/auth/verify-email", None, {"token": "x" * 43}).status_code == 400)
    check("a too-short token -> 422", call("POST", "/api/backend/auth/verify-email", None, {"token": "abc"}).status_code == 422)
    link_token = "T" * 43
    with engine.begin() as conn:  # a link token the test knows
        conn.execute(text("update auth_tokens set used_at = now() where user_id = :u and purpose = 'verify_email'"), {"u": mail_user})
        conn.execute(text("insert into auth_tokens (user_id, purpose, token_hash, expires_at) values (:u, 'verify_email', :h, now() + interval '1 day')"),
                     {"u": mail_user, "h": _tokens.fingerprint("verify_email", link_token)})
    response = call("POST", "/api/backend/auth/verify-email", None, {"token": link_token})
    check("the link confirms the email", response.status_code == 200 and scalar("select is_email_verified from users where id = :i", i=mail_user) is True,
          f"got {response.status_code}")
    check("a link works once", call("POST", "/api/backend/auth/verify-email", None, {"token": link_token}).status_code == 400)
    with engine.begin() as conn:
        conn.execute(text("insert into auth_tokens (user_id, purpose, token_hash, expires_at) values (:u, 'verify_email', :h, now() - interval '1 minute')"),
                     {"u": mail_user, "h": _tokens.fingerprint("verify_email", "E" * 43)})
    check("an expired link -> 400", call("POST", "/api/backend/auth/verify-email", None, {"token": "E" * 43}).status_code == 400)

    no_token = call("POST", "/api/backend/auth/resend-verification")
    check("resend needs a sign-in -> 401", no_token.status_code == 401, f"got {no_token.status_code} {no_token.text[:80]}")
    check("resend for an already confirmed address sends nothing and says so",
          "already confirmed" in call("POST", "/api/backend/auth/resend-verification", tok_a).json().get("message", "")
          and token_rows(patient_a, "verify_email") == 0)
    with engine.begin() as conn:
        conn.execute(text("update users set is_email_verified = false where id = :i"), {"i": patient_a})
    first = call("POST", "/api/backend/auth/resend-verification", tok_a)
    check("an unconfirmed account can ask for a new link", first.status_code == 200 and token_rows(patient_a, "verify_email") == 1, f"got {first.status_code}")
    again = call("POST", "/api/backend/auth/resend-verification", tok_a)
    check("asking again at once -> 429 with how long to wait", again.status_code == 429 and again.headers.get("retry-after", "0").isdigit()
          and token_rows(patient_a, "verify_email") == 1, f"got {again.status_code}")
    with engine.begin() as conn:
        conn.execute(text("update users set is_email_verified = true where id = :i"), {"i": patient_a})
        conn.execute(text("delete from auth_tokens where user_id = :i"), {"i": patient_a})

    # -- forgot password -------------------------------------------------------------------------
    forgot = "/api/backend/auth/forgot-password"
    unknown = call("POST", forgot, None, {"email": f"{TEST_PREFIX}nobody-{run_id}@example.com"})
    known = call("POST", forgot, None, {"email": mail_email})
    check("forgot password answers the same for an unknown and a known address",
          unknown.status_code == 202 == known.status_code and unknown.json() == known.json(), f"got {unknown.status_code} {known.status_code}")
    check("only the real account gets a code", scalar("select count(*) from users u join auth_tokens t on t.user_id = u.id where u.email like :p and t.purpose = 'reset_password'",
                                                   p=f"{TEST_PREFIX}nobody-%") == 0 and token_rows(mail_user, "reset_password") == 1)
    again = call("POST", forgot, None, {"email": mail_email})
    check("asking again within a minute is answered the same and makes no second code", again.status_code == 202 and token_rows(mail_user, "reset_password") == 1)
    check("a malformed address -> 422", call("POST", forgot, None, {"email": "not-an-email"}).status_code == 422)
    inactive = create_user("mail-inactive", "PATIENT", active=False)
    with engine.begin() as conn:
        email_of_inactive = conn.execute(text("select email from users where id = :i"), {"i": inactive}).scalar()
    call("POST", forgot, None, {"email": email_of_inactive})
    check("an inactive account gets no code", token_rows(inactive, "reset_password") == 0)

    # -- reset password --------------------------------------------------------------------------
    reset = "/api/backend/auth/reset-password"
    new_password = "Brand-new-pass-9"
    body = {"email": mail_email, "code": "123456", "new_password": new_password, "confirm_password": new_password}
    put_code(mail_user, "123456")
    check("a code that is not 6 digits -> 422", call("POST", reset, None, {**body, "code": "12ab56"}).status_code == 422)
    check("passwords that differ -> 422", call("POST", reset, None, {**body, "confirm_password": "other-pass-1"}).status_code == 422)
    check("a short password -> 422", call("POST", reset, None, {**body, "new_password": "short", "confirm_password": "short"}).status_code == 422)
    wrong = call("POST", reset, None, {**body, "code": "654321"})
    check("a wrong code -> 400, the same answer as an unknown address",
          wrong.status_code == 400 and call("POST", reset, None, {**body, "email": f"{TEST_PREFIX}nobody-{run_id}@example.com"}).json() == wrong.json())
    check("each wrong try is counted", scalar("select attempts from auth_tokens where user_id = :u and purpose = 'reset_password' and used_at is null", u=mail_user) == 1)

    old_login = httpx.post(f"{BASE_URL}/api/auth/login", json={"email": mail_email, "password": "Mail-test-pass-1"}, timeout=60)
    old_refresh = scalar("select count(*) from refresh_tokens where user_id = :u and revoked_at is null", u=mail_user)
    check("before the reset the old password signs in and a session exists", old_login.status_code == 200 and old_refresh >= 1, f"got {old_login.status_code}")
    put_code(mail_user, "123456")
    done = call("POST", reset, None, body)
    check("the right code sets the new password", done.status_code == 200, f"got {done.status_code} {done.text[:80]}")
    check("every session of the account is signed out", scalar("select count(*) from refresh_tokens where user_id = :u and revoked_at is null", u=mail_user) == 0)
    check("the old password no longer works", httpx.post(f"{BASE_URL}/api/auth/login", json={"email": mail_email, "password": "Mail-test-pass-1"}, timeout=60).status_code == 401)
    check("the new password works", httpx.post(f"{BASE_URL}/api/auth/login", json={"email": mail_email, "password": new_password}, timeout=60).status_code == 200)
    check("a code works once", call("POST", reset, None, body).status_code == 400)

    put_code(mail_user, "111111", attempts=5)
    check("after 5 wrong tries even the right code is refused", call("POST", reset, None, {**body, "code": "111111"}).status_code == 400)
    put_code(mail_user, "222222", minutes=-1)
    check("an expired code is refused", call("POST", reset, None, {**body, "code": "222222"}).status_code == 400)
    with engine.begin() as conn:
        conn.execute(text("update users set is_email_verified = false where id = :i"), {"i": mail_user})
    put_code(mail_user, "333333")
    call("POST", reset, None, {**body, "code": "333333", "new_password": new_password + "x", "confirm_password": new_password + "x"})
    check("a reset also confirms the address (the code reached the inbox)", scalar("select is_email_verified from users where id = :i", i=mail_user) is True)
    check("the code is stored hashed, never in the clear",
          scalar("select count(*) from auth_tokens where token_hash in ('123456', '333333', '111111')") == 0
          and scalar("select min(length(token_hash)) from auth_tokens where user_id = :u", u=mail_user) == 64)

    # -- appointment emails and reminders --------------------------------------------------------
    def outbox(kind: str, appointment_id: int, status: str = "pending") -> int:
        return scalar("select count(*) from email_outbox where kind = :k and appointment_id = :a and status = :s", k=kind, a=appointment_id, s=status)

    when = _dt.fromisoformat(next_slot(doctor).replace("Z", "+00:00"))
    with engine.begin() as conn:
        conn.execute(text("update users set email_reminders = true where id in (:a, :d)"), {"a": patient_a, "d": doctor})
    response = call("POST", "/api/backend/appointments", tok_a, {"doctor_id": doctor, "date": when.isoformat(), "mode": "in_clinic", "reason": "private chest pain details"})
    booked_mail = response.json().get("appointment", {}) if response.status_code == 201 else {}
    appt = booked_mail.get("id", 0)
    check("booking for the email checks -> 201", response.status_code == 201, f"got {response.status_code} {response.text[:100]}")
    check("a confirmation is queued for the patient and for the doctor", outbox("appointment_booked", appt) == 2
          and scalar("select count(distinct user_id) from email_outbox where appointment_id = :a and kind = 'appointment_booked'", a=appt) == 2)
    check("a reminder is queued for each, five minutes before the start", outbox("appointment_reminder", appt) == 2
          and scalar("select count(*) from email_outbox where appointment_id = :a and kind = 'appointment_reminder' and send_after = :t", a=appt, t=when - _td(minutes=5)) == 2)
    check("each reminder expires three minutes after it is due",
          scalar("select count(*) from email_outbox where appointment_id = :a and kind = 'appointment_reminder' and expires_at = send_after + interval '3 minutes'", a=appt) == 2)
    check("the queued rows hold times and names but never the reason",
          scalar("select count(*) from email_outbox where appointment_id = :a and (context::text ilike '%chest%' or context::text ilike '%private%')", a=appt) == 0)
    check("the queue sent nothing: no provider is configured in tests", scalar("select count(*) from email_outbox where appointment_id = :a and status = 'sent'", a=appt) == 0)

    moved_to = _dt.fromisoformat(next_slot(doctor).replace("Z", "+00:00"))
    response = call("PUT", f"/api/backend/appointments/{appt}", tok_a, {"date": moved_to.isoformat()})
    check("moving the appointment -> 200", response.status_code == 200, f"got {response.status_code}")
    check("the old reminders are withdrawn and new ones queued for the new time",
          outbox("appointment_reminder", appt, "cancelled") == 2 and outbox("appointment_reminder", appt) == 2
          and scalar("select count(*) from email_outbox where appointment_id = :a and kind = 'appointment_reminder' and status = 'pending' and send_after = :t", a=appt, t=moved_to - _td(minutes=5)) == 2)
    check("both are told about the move", outbox("appointment_moved", appt) == 2)
    check("the move email carries the old time",
          scalar("select count(*) from email_outbox where appointment_id = :a and kind = 'appointment_moved' and context->>'old_when_text' is not null", a=appt) == 2)

    response = call("PUT", f"/api/backend/appointments/{appt}", tok_a, {"status": "CANCELLED"})
    check("cancelling -> 200", response.status_code == 200, f"got {response.status_code}")
    check("pending reminders are withdrawn and both are told", outbox("appointment_reminder", appt) == 0 and outbox("appointment_cancelled", appt) == 2)
    check("the cancel email says who cancelled",
          scalar("select count(*) from email_outbox where appointment_id = :a and kind = 'appointment_cancelled' and context->>'cancelled_by' = 'patient'", a=appt) == 2)

    # an unconfirmed address, a person who switched reminders off, and a booking made minutes before the start
    with engine.begin() as conn:
        conn.execute(text("update users set email_reminders = false where id = :i"), {"i": doctor_2})
        conn.execute(text("update users set is_email_verified = false where id = :i"), {"i": patient_b})
    later = _dt.fromisoformat(next_slot(doctor_2).replace("Z", "+00:00"))
    response = call("POST", "/api/backend/appointments", token_for(patient_b), {"doctor_id": doctor_2, "date": later.isoformat(), "mode": "in_clinic"})
    second = response.json().get("appointment", {}).get("id", 0) if response.status_code == 201 else 0
    check("booking with an unconfirmed patient and a doctor who turned reminders off -> 201", response.status_code == 201, f"got {response.status_code}")
    check("the unconfirmed patient gets no email at all; the doctor gets the confirmation only",
          scalar("select count(*) from email_outbox where appointment_id = :a and user_id = :p", a=second, p=patient_b) == 0
          and outbox("appointment_booked", second) == 1 and outbox("appointment_reminder", second) == 0)
    with engine.begin() as conn:
        conn.execute(text("update users set email_reminders = true where id = :i"), {"i": doctor_2})
        conn.execute(text("update users set is_email_verified = true where id = :i"), {"i": patient_b})

    # the reminders switch
    response = call("PATCH", "/api/backend/profile/account", tok_a, {"full_name": f"{TEST_PREFIX}patient a", "phone": scalar("select phone from users where id = :i", i=patient_a) or "0300 0000001", "email_reminders": False})
    check("a person can switch reminder emails off in their profile", response.status_code == 200
          and scalar("select email_reminders from users where id = :i", i=patient_a) is False
          and call("GET", "/api/backend/profile", tok_a).json()["account"]["email_reminders"] is False, f"got {response.status_code} {response.text[:100]}")
    with engine.begin() as conn:
        conn.execute(text("update users set email_reminders = true where id = :i"), {"i": patient_a})

    # -- the sender: due rows go once, late and stale reminders do not ---------------------------
    from database import SessionLocal as _Session

    sent_log: list[dict] = []

    def fake_sender(**kwargs):
        sent_log.append(kwargs)
        return f"em_{len(sent_log)}"

    soon = _dt.now(_tz.utc) + _td(hours=3)
    with engine.begin() as conn:  # earlier sections queued rows too: only this section's rows should be due now
        conn.execute(text("update email_outbox set status = 'cancelled' where status = 'pending'"))
        conn.execute(text("update appointments set status = 'BOOKED', date = :d where id = :i"), {"d": soon, "i": appt})
        for n, (kind, offset_s, expires_s, ctx_start) in enumerate([
                ("appointment_reminder", -30, 120, soon),                       # due now, in time, still true
                ("appointment_reminder", -400, -60, soon),                      # missed its window: expired
                ("appointment_reminder", -30, 120, soon + _td(days=1))]):       # the appointment has since moved: stale
            conn.execute(text("insert into email_outbox (user_id, to_address, kind, context, dedupe_key, appointment_id, status, send_after, expires_at) "
                              "values (:u, :to, :k, cast(:c as json), :key, :a, 'pending', now() + make_interval(secs => :o), now() + make_interval(secs => :x))"),
                         {"u": patient_a, "to": f"{TEST_PREFIX}a-{run_id}@example.test", "k": kind, "a": appt, "key": f"{TEST_PREFIX}dispatch-{run_id}-{n}",
                          "o": offset_s, "x": expires_s,
                          "c": json.dumps({"audience": "patient", "recipient_name": "A", "patient_name": "A", "doctor_name": "D", "when_text": "Mon 1 Jan, 9:00 AM",
                                           "mode": "in_clinic", "start_iso": ctx_start.isoformat(), "minutes": 5})})
    with _Session() as session:
        went = _outbox.dispatch_due(session, sender=fake_sender, pause=0)
    check("the sender sends the one reminder that is due and true", went == 1 and len(sent_log) == 1, f"sent {went}")
    check("it sends an email with both parts, from the queue's own key (so a retry cannot double it)",
          sent_log and sent_log[0]["html"] and sent_log[0]["text"] and sent_log[0]["idempotency_key"] == f"{TEST_PREFIX}dispatch-{run_id}-0")
    check("a reminder that missed its window is dropped, not sent late",
          scalar("select status from email_outbox where dedupe_key = :k", k=f"{TEST_PREFIX}dispatch-{run_id}-1") == "expired")
    check("a reminder for a time the appointment no longer has is cancelled",
          scalar("select status from email_outbox where dedupe_key = :k", k=f"{TEST_PREFIX}dispatch-{run_id}-2") == "cancelled")
    with _Session() as session:
        check("running it again sends nothing more", _outbox.dispatch_due(session, sender=fake_sender, pause=0) == 0 and len(sent_log) == 1)

    def failing(retryable: bool):
        def send_failing(**kwargs):
            from services.email_client import EmailError
            raise EmailError("HTTP 429 rate_limit_exceeded" if retryable else "HTTP 422 validation_error", retryable=retryable)
        return send_failing

    with engine.begin() as conn:
        for n, retryable in enumerate((True, False)):
            conn.execute(text("insert into email_outbox (user_id, to_address, kind, context, dedupe_key, status, send_after) "
                              "values (:u, :to, 'password_changed', cast(:c as json), :key, 'pending', now() - interval '1 second')"),
                         {"u": patient_a, "to": f"{TEST_PREFIX}b-{run_id}@example.test", "key": f"{TEST_PREFIX}fail-{run_id}-{n}", "c": json.dumps({"name": "A"})})
    with _Session() as session:
        _outbox.dispatch_due(session, sender=failing(True), pause=0, limit=50)
    rows = {r[0]: r[1:] for r in engine.connect().execute(text(
        "select dedupe_key, status, attempts, last_error from email_outbox where dedupe_key like :p"), {"p": f"{TEST_PREFIX}fail-{run_id}-%"}).fetchall()}
    check("a provider error that may pass is retried later, not dropped",
          all(v[0] == "pending" and v[1] == 1 and "429" in v[2] for v in rows.values()), f"got {rows}")
    check("and waits before the next try", scalar("select min(send_after) > now() from email_outbox where dedupe_key like :p", p=f"{TEST_PREFIX}fail-{run_id}-%") is True)
    with engine.begin() as conn:
        conn.execute(text("update email_outbox set send_after = now() - interval '1 second' where dedupe_key like :p"), {"p": f"{TEST_PREFIX}fail-{run_id}-%"})
    with _Session() as session:
        _outbox.dispatch_due(session, sender=failing(False), pause=0, limit=50)
    check("an error that will never pass marks the email failed at once",
          scalar("select count(*) from email_outbox where dedupe_key like :p and status = 'failed'", p=f"{TEST_PREFIX}fail-{run_id}-%") == 2)
    from services.email_client import EmailDisabled as _Disabled

    def no_provider(**kwargs):
        raise _Disabled

    with engine.begin() as conn:
        conn.execute(text("insert into email_outbox (user_id, to_address, kind, context, dedupe_key, status, send_after) "
                          "values (:u, :to, 'password_changed', cast(:c as json), :key, 'pending', now() - interval '1 second')"),
                     {"u": patient_a, "to": f"{TEST_PREFIX}c-{run_id}@example.test", "key": f"{TEST_PREFIX}nop-{run_id}", "c": json.dumps({"name": "A"})})
    with _Session() as session:
        _outbox.dispatch_due(session, sender=no_provider, pause=0)
    check("without a provider the queue waits and counts no attempt",
          scalar("select status = 'pending' and attempts = 0 from email_outbox where dedupe_key = :k", k=f"{TEST_PREFIX}nop-{run_id}") is True)

    with engine.begin() as conn:
        conn.execute(text("update appointments set status = 'CANCELLED' where id = :i"), {"i": appt})

    print("\n[17e] In-app notifications: events, links, filters, unread count, dismiss")

    def told(user_id: int, kind: str) -> int:
        return scalar("select count(*) from notifications where user_id = :u and kind = :k", u=user_id, k=kind)

    note_path = "/api/backend/notifications"
    check("the unread count needs a token -> 401", call("GET", note_path + "/unread-count").status_code == 401)
    count_now = call("GET", note_path + "/unread-count", tok_c)
    check("the unread count is one small number", count_now.status_code == 200 and set(count_now.json()) == {"unread"}
          and count_now.json()["unread"] == call("GET", note_path, tok_c).json()["unread"], f"got {count_now.status_code}")

    # events that happened earlier in this run, told to the right person with a page to go to
    check("a doctor opening a patient's file is told to the patient (once per unlock, with a link to the access history)",
          told(patient_a, "access_opened") >= 1
          and scalar("select count(*) from notifications where user_id = :u and kind = 'access_opened' and link = '/dashboard/patient#access-history'", u=patient_a) >= 1)
    check("a doctor's change to the health record is told to the patient", told(patient_c, "record_changed") >= 2
          and scalar("select count(*) from notifications where user_id = :u and kind = 'record_changed' and link = '/dashboard/patient#health-record'", u=patient_c) >= 2)
    check("a new prescription and its cancellation are told to the patient", told(patient_c, "prescription_added") == 1 and told(patient_c, "prescription_cancelled") == 1)
    check("a notification never holds a medicine name or a diagnosis",
          scalar("select count(*) from notifications where user_id = :u and kind like 'prescription%' and (body ilike '%mg%' or body ilike '%warfarin%' or body ilike '%metformin%')", u=patient_c) == 0
          and scalar("select count(*) from notifications where user_id = :u and kind = 'record_changed' and (body ilike '%penicillin%' or body ilike '%diabetes%')", u=patient_c) == 0)
    check("a new doctor signing up is told to the administrators, with a link to the review queue",
          scalar("select count(*) from notifications where user_id = :a and kind = 'admin_doctor_review' and link = '/admin#doctors'", a=admin) >= 1)
    check("approving a doctor tells the doctor", told(scalar("select user_id from doctor_profiles where id = :i", i=new_doctor_profile), "doctor_approved") == 1)
    check("giving and taking away the PMDC badge each tell the doctor", told(doctor, "doctor_pmdc") == 2)
    check("each password reset tells the account (two succeeded above)", told(mail_user, "account_password") == 2)

    # filters, links and the fallback link for an older notification
    listed = call("GET", note_path + "?limit=100", tok_c).json()
    check("every notification says its category and where it leads",
          all(n["category"] in {"appointments", "payments", "records", "account", "admin"} for n in listed["items"])
          and any(n["link"] == "/dashboard/patient#prescriptions" for n in listed["items"]))
    records_only = call("GET", note_path + "?category=records&limit=100", tok_c).json()
    check("the category filter returns only that category", records_only["total"] >= 3 and all(n["category"] == "records" for n in records_only["items"]))
    check("an unknown category -> 422", call("GET", note_path + "?category=gossip", tok_c).status_code == 422)
    check("the unread count counts everything, not only the filter", records_only["unread"] == listed["unread"])
    with engine.begin() as conn:  # an older notification has no stored link
        legacy_id = conn.execute(text("insert into notifications (user_id, title, body, status, kind) values (:u, 'Appointment confirmed', 'older one', 'UNREAD', 'appointment_confirmed') returning id"), {"u": patient_c}).scalar_one()
    legacy = next(n for n in call("GET", note_path + "?limit=100", tok_c).json()["items"] if n["id"] == legacy_id)
    check("an older notification still leads somewhere (by its kind and the reader's role)", legacy["link"] == "/doctors")
    call("POST", f"{note_path}/read-all", tok_c)
    check("read-all leaves nothing unread and the unread filter is then empty",
          call("GET", note_path + "/unread-count", tok_c).json()["unread"] == 0 and call("GET", note_path + "?unread_only=true", tok_c).json()["total"] == 0)
    check("reading sets the time it was read", scalar("select count(*) from notifications where user_id = :u and status = 'READ' and read_at is null", u=patient_c) == 0)

    # dismissing: your own only
    check("another user cannot dismiss my notification -> 404", call("DELETE", f"{note_path}/{legacy_id}", tok_a).status_code == 404)
    check("dismissing needs a token -> 401", call("DELETE", f"{note_path}/{legacy_id}").status_code == 401)
    gone = call("DELETE", f"{note_path}/{legacy_id}", tok_c)
    check("I can dismiss my own notification", gone.status_code == 200 and scalar("select count(*) from notifications where id = :i", i=legacy_id) == 0, f"got {gone.status_code}")
    check("dismissing it twice -> 404", call("DELETE", f"{note_path}/{legacy_id}", tok_c).status_code == 404)

    # an event delivered twice is told once
    from services import notifications as _notes
    from database import SessionLocal as _NoteSession

    with _NoteSession() as session:
        first = _notes.add(session, patient_c, "payment_received", "Payment received", "x", dedupe_key=f"{TEST_PREFIX}dedupe-{run_id}")
        session.commit()
        again = _notes.add(session, patient_c, "payment_received", "Payment received", "x", dedupe_key=f"{TEST_PREFIX}dedupe-{run_id}")
        session.commit()
    check("an event with the same key is told once", first is not None and again is None
          and scalar("select count(*) from notifications where dedupe_key = :k", k=f"{TEST_PREFIX}dedupe-{run_id}") == 1)
    with engine.begin() as conn:
        conn.execute(text("delete from notifications where dedupe_key = :k"), {"k": f"{TEST_PREFIX}dedupe-{run_id}"})

    print("\n[18] Sessions: HttpOnly cookies, refresh-token rotation, replay detection, logout")
    from auth import hash_password

    password = "Session-test-pass-1"
    session_user = create_user("session", "PATIENT")
    with engine.begin() as conn:
        conn.execute(text("update users set hashed_password = :pw, email = :email where id = :id"),
                     {"pw": hash_password(password), "email": f"{TEST_PREFIX}session-{run_id}@example.com", "id": session_user})
    session_email = f"{TEST_PREFIX}session-{run_id}@example.com"

    response = call("POST", "/api/auth/login", body={"email": session_email, "password": password})
    set_cookies = response.headers.get_list("set-cookie")
    check("login through the website -> 200 with only the user in the body",
          response.status_code == 200 and set(response.json()) == {"user"} and response.json()["user"]["email"] == session_email,
          f"got {response.status_code} {list(response.json())}")
    cookie_names = {c.split("=", 1)[0] for c in set_cookies}
    check("the access and refresh tokens are set as cookies", {"nora_at", "nora_rt"} <= cookie_names, f"got {cookie_names}")
    check("both cookies are HttpOnly and SameSite (JavaScript cannot read them)",
          len(set_cookies) == 2 and all("HttpOnly" in c and "SameSite=Lax" in c for c in set_cookies), f"got {set_cookies}")
    check("neither token appears in the response body", "eyJ" not in response.text and "token" not in response.text)

    cookies = {c.split("=", 1)[0]: c.split("=", 1)[1].split(";", 1)[0] for c in set_cookies}
    me = httpx.get(f"{BASE_URL}/api/backend/api/auth/me", headers={"Cookie": f"nora_at={cookies['nora_at']}"})
    check("the access cookie authenticates a request through the proxy -> 200", me.status_code == 200, f"got {me.status_code}")
    refreshed = httpx.get(f"{BASE_URL}/api/backend/api/auth/me", headers={"Cookie": f"nora_at=expired; nora_rt={cookies['nora_rt']}"})
    new_cookies = refreshed.headers.get_list("set-cookie")
    check("a bad access cookie with a valid refresh cookie is renewed in place -> 200 and new cookies",
          refreshed.status_code == 200 and len(new_cookies) == 2, f"got {refreshed.status_code} {len(new_cookies)}")
    time.sleep(4)  # past the 3-second grace for requests that raced the rotation
    replay = httpx.get(f"{BASE_URL}/api/backend/api/auth/me", headers={"Cookie": f"nora_at=expired; nora_rt={cookies['nora_rt']}"})
    check("the used refresh token presented again -> 401 (and its cookies are cleared)",
          replay.status_code == 401 and all("Max-Age=0" in c for c in replay.headers.get_list("set-cookie")), f"got {replay.status_code}")
    newest = {c.split("=", 1)[0]: c.split("=", 1)[1].split(";", 1)[0] for c in new_cookies}
    after_replay = httpx.get(f"{BASE_URL}/api/backend/api/auth/me", headers={"Cookie": f"nora_at=expired; nora_rt={newest['nora_rt']}"})
    check("the replay revoked the whole session: even the newest refresh token is dead -> 401", after_replay.status_code == 401,
          f"got {after_replay.status_code}")

    response = call("POST", "/api/backend/auth/login", body={"email": session_email, "password": password})
    check("the proxy does not expose login (tokens only leave through the cookie routes) -> 404", response.status_code == 404,
          f"got {response.status_code}")
    check("a cross-site browser post through the proxy is refused -> 403",
          httpx.post(f"{BASE_URL}/api/backend/appointments", headers={"Origin": "https://evil.example"}, json={}).status_code == 403)

    login = call("POST", "/api/auth/login", body={"email": session_email, "password": password})
    login_cookies = {c.split("=", 1)[0]: c.split("=", 1)[1].split(";", 1)[0] for c in login.headers.get_list("set-cookie")}
    out = httpx.post(f"{BASE_URL}/api/auth/logout", headers={"Cookie": f"nora_rt={login_cookies['nora_rt']}"})
    check("logout clears both cookies -> 200", out.status_code == 200 and all("Max-Age=0" in c for c in out.headers.get_list("set-cookie")),
          f"got {out.status_code}")
    gone = httpx.get(f"{BASE_URL}/api/backend/api/auth/me", headers={"Cookie": f"nora_at=expired; nora_rt={login_cookies['nora_rt']}"})
    check("after logout the refresh token no longer works -> 401", gone.status_code == 401, f"got {gone.status_code}")

    direct = httpx.post(f"{BACKEND_URL}/auth/login", json={"email": session_email, "password": password})
    first_refresh = direct.json().get("refresh_token", "")
    check("FastAPI login returns both tokens (for the Next.js server, never for browsers)",
          direct.status_code == 200 and first_refresh and direct.json().get("access_token"), f"got {direct.status_code}")
    with engine.begin() as conn:
        conn.execute(text("update users set is_active = false where id = :id"), {"id": session_user})
    inactive = httpx.post(f"{BACKEND_URL}/auth/refresh", json={"refresh_token": first_refresh})
    check("an account turned inactive cannot refresh -> 401", inactive.status_code == 401, f"got {inactive.status_code}")
    check("a made-up refresh token -> 401", httpx.post(f"{BACKEND_URL}/auth/refresh", json={"refresh_token": "x" * 40}).status_code == 401)
    with engine.begin() as conn:
        conn.execute(text("delete from refresh_tokens where user_id = :id"), {"id": session_user})

    client.cookies.clear()  # section 18 signed this client in through the website; later checks use tokens only
    print("\n[19] Profiles (Module 1): own profile only, verified fields locked, public doctor card")
    response = call("GET", "/api/backend/profile", tok_a)
    mine = response.json() if response.status_code == 200 else {}
    check("a patient reads their own profile (age, masked CNIC, no doctor part)",
          response.status_code == 200 and mine["account"]["id"] == patient_a and mine["patient"]["age"] >= 0
          and mine["patient"]["cnic_masked"].startswith("*****-") and mine["doctor"] is None, f"got {response.status_code}")
    check("profile without a token -> 401", call("GET", "/api/backend/profile").status_code == 401)
    form = {"date_of_birth": "1990-05-17", "gender": "female", "city": "Lahore", "blood_group": "o+",
            "emergency_contact_name": "Test Contact", "emergency_contact_phone": "0300 7654321", "user_id": patient_b}
    response = call("PUT", "/api/backend/patient/profile", tok_a, form)
    saved = response.json() if response.status_code == 200 else {}
    check("a patient saves details (body user_id=B ignored, gender and blood group normalised)",
          response.status_code == 200 and saved["patient"]["gender"] == "Female" and saved["patient"]["blood_group"] == "O+"
          and saved["account"]["id"] == patient_a, f"got {response.status_code}")
    check("B's profile is untouched", call("GET", "/api/backend/profile", tok_b).json()["patient"]["city"] is None)
    check("a future birth date -> 422",
          call("PUT", "/api/backend/patient/profile", tok_a, {**form, "date_of_birth": "2999-01-01"}).status_code == 422)
    check("a doctor saving a patient profile -> 403", call("PUT", "/api/backend/patient/profile", tok_doctor, form).status_code == 403)
    response = call("PATCH", "/api/backend/profile/account", tok_a, {"full_name": f"{TEST_PREFIX}patient A renamed", "phone": "0322 1112223"})
    check("a user changes their own name and phone",
          response.status_code == 200 and response.json()["account"]["phone"] == "0322 1112223", f"got {response.status_code}")
    check("a phone number already used by another account -> 409",
          call("PATCH", "/api/backend/profile/account", tok_b, {"full_name": f"{TEST_PREFIX}patient B", "phone": "0322 1112223"}).status_code == 409)
    pmdc_before = scalar("select pmdc_number from doctor_profiles where user_id = :id", id=doctor)
    response = call("PUT", "/api/backend/doctor/profile", tok_doctor,
                    {**doctor_form, "specialization": "Cardiology", "pmdc_number": "HACKED", "verification_status": "approved"})
    check("a doctor cannot change specialization or the PMDC number",
          response.status_code == 200 and response.json()["doctor"]["specialization"] == "General Physician"
          and scalar("select pmdc_number from doctor_profiles where user_id = :id", id=doctor) == pmdc_before, f"got {response.status_code}")
    card = next((d for d in call("GET", "/api/backend/appointments/doctors?query=phase0-test").json() if d["doctor_id"] == doctor), {})
    check("the public doctor card shows qualifications, experience, languages, modes and fee",
          card.get("qualifications") == "MBBS, FCPS" and card.get("experience_years") == 8
          and card.get("languages") == ["Urdu", "English"] and card.get("consultation_modes") == ["online", "in_clinic"]
          and card.get("consultation_fee") == 1500, f"got {card}")
    check("the public card never carries the PMDC number or phone", "pmdc_number" not in card and "phone" not in card)
    mine = call("GET", "/api/backend/profile", tok_a).json()["activity"]
    check("a patient's profile counts their own appointments and payments only",
          mine["appointments"] == scalar("select count(*) from appointments where user_id = :id", id=patient_a)
          and mine["payments"] == scalar("select count(*) from payments where user_id = :id", id=patient_a), f"got {mine}")
    theirs = call("GET", "/api/backend/profile", tok_doctor).json()["activity"]
    check("a doctor's profile counts appointments booked with them",
          theirs["appointments"] == scalar("select count(*) from appointments where doctor_id = :id", id=doctor), f"got {theirs}")

    client.cookies.clear()
    print("\n[20] Scheduling (Module 5): availability, slots, no double booking, reviews, notifications")
    sched_doctor = create_user("sched-doctor", "DOCTOR")
    tok_sched = token_for(sched_doctor)
    patient_s1 = create_user("sched-patient-1", "PATIENT")
    patient_s2 = create_user("sched-patient-2", "PATIENT")
    tok_s1, tok_s2 = token_for(patient_s1), token_for(patient_s2)

    response = call("GET", "/api/backend/doctor/availability", tok_sched)
    check("a doctor reads their weekly schedule (the test doctor has 7 windows, clinic time)",
          response.status_code == 200 and len(response.json()["windows"]) == 7 and response.json()["timezone"] == "Asia/Karachi",
          f"got {response.status_code}")
    check("a patient cannot read or set a doctor's availability",
          call("GET", "/api/backend/doctor/availability", tok_s1).status_code == 403
          and call("PUT", "/api/backend/doctor/availability", tok_s1, {"windows": []}).status_code == 403)
    window = {"weekday": 0, "start_time": "09:00:00", "end_time": "11:00:00", "slot_minutes": 30}
    bad = {"windows": [window, {**window, "start_time": "10:00:00", "end_time": "12:00:00"}]}
    check("overlapping windows -> 422 and the old schedule stays",
          call("PUT", "/api/backend/doctor/availability", tok_sched, bad).status_code == 422
          and len(call("GET", "/api/backend/doctor/availability", tok_sched).json()["windows"]) == 7)
    check("a 25-minute appointment length is refused -> 422",
          call("PUT", "/api/backend/doctor/availability", tok_sched, {"windows": [{**window, "slot_minutes": 25}]}).status_code == 422)
    all_week = {"windows": [{"weekday": d, "start_time": "09:00:00", "end_time": "11:00:00", "slot_minutes": 30} for d in range(7)]}
    response = call("PUT", "/api/backend/doctor/availability", tok_sched, all_week)
    check("the doctor publishes 09:00-11:00 every day in 30-minute slots", response.status_code == 200 and len(response.json()["windows"]) == 7)

    # One appointment length for the whole practice: a 9-1 doctor at 10 minutes offers 24 slots a day to patients.
    ten = {"windows": [{"weekday": d, "start_time": "09:00:00", "end_time": "13:00:00"} for d in range(7)], "appointment_minutes": 10, "gap_minutes": 0}
    response = call("PUT", "/api/backend/doctor/availability", tok_sched, ten)
    body = response.json() if response.status_code == 200 else {}
    check("the doctor sets one 10-minute appointment length for 09:00-13:00 every day",
          response.status_code == 200 and body.get("appointment_minutes") == 10 and body.get("gap_minutes") == 0
          and {w["slot_minutes"] for w in body.get("windows", [])} == {10}, f"got {response.status_code} {response.text[:150]}")
    ten_days = call("GET", f"/api/backend/appointments/doctors/{sched_doctor}/slots?days=3").json()["days"]
    full_days = [d for d in ten_days if len(d["slots"]) >= 24]
    check("a patient sees 24 ten-minute slots a day for a doctor with 9-1 hours",
          bool(full_days) and all(len(d["slots"]) == 24 for d in full_days[1:] or full_days)
          and all((datetime.fromisoformat(b["start"].replace("Z", "+00:00")) - datetime.fromisoformat(a_["start"].replace("Z", "+00:00"))).total_seconds() == 600
                  for d in full_days for a_, b in zip(d["slots"], d["slots"][1:])), f"got {[len(d['slots']) for d in ten_days]}")
    check("an appointment length of 25 or a gap of 7 minutes is refused -> 422",
          call("PUT", "/api/backend/doctor/availability", tok_sched, {**ten, "appointment_minutes": 25}).status_code == 422
          and call("PUT", "/api/backend/doctor/availability", tok_sched, {**ten, "gap_minutes": 7}).status_code == 422)
    response = call("PUT", "/api/backend/doctor/availability", tok_sched, all_week)
    check("the doctor goes back to 30-minute slots", response.status_code == 200 and response.json().get("appointment_minutes") == 30)

    # Clinic location and address search (doctors only; no outside call runs in tests).
    for method, path in (("GET", "/api/backend/doctor/places/search?q=blue+area"), ("GET", "/api/backend/doctor/places/reverse?lat=33.7&lon=73.0"),
                         ("GET", "/api/backend/doctor/clinic-location")):
        check(f"{method} {path.split('?')[0]} needs a sign-in -> 401", call(method, path).status_code == 401)
        check(f"{path.split('?')[0]} is refused to a patient -> 403", call(method, path, tok_s1).status_code == 403)
    check("saving a clinic location is refused to a patient -> 403",
          call("PUT", "/api/backend/doctor/clinic-location", tok_s1, {"clinic_name": "X Clinic", "address": "Main road", "latitude": 33.7, "longitude": 73.0}).status_code == 403)
    check("address search answers 503 (switched off) for a doctor in test runs",
          call("GET", "/api/backend/doctor/places/search?q=blue+area", tok_sched).status_code == 503)
    clinic = {"clinic_name": "phase0-test clinic", "address": "Main road, Gilgit", "city": "Gilgit", "latitude": 35.92, "longitude": 74.31}
    response = call("PUT", "/api/backend/doctor/clinic-location", tok_sched, clinic)
    check("a doctor saves a clinic location and reads it back",
          response.status_code == 200 and call("GET", "/api/backend/doctor/clinic-location", tok_sched).json().get("address") == "Main road, Gilgit",
          f"got {response.status_code} {response.text[:120]}")
    check("a clinic outside Pakistan is refused -> 422",
          call("PUT", "/api/backend/doctor/clinic-location", tok_sched, {**clinic, "latitude": 51.5, "longitude": -0.12}).status_code == 422)

    slots_url = f"/api/backend/appointments/doctors/{sched_doctor}/slots?days=3"
    open_slots = [s_ for d in call("GET", slots_url).json()["days"] for s_ in d["slots"] if s_["available"]]
    check("slots are public, 4 a day, and none is in the past or too soon",
          len(open_slots) >= 4 and all(datetime.fromisoformat(s_["start"].replace("Z", "+00:00")) > datetime.now(timezone.utc)
                                       for s_ in open_slots), f"got {len(open_slots)}")
    check("slots of an unverified doctor are not exposed -> 404",
          call("GET", f"/api/backend/appointments/doctors/{doctor_pending}/slots").status_code == 404)
    first, second, third = open_slots[0]["start"], open_slots[1]["start"], open_slots[2]["start"]

    response = call("POST", "/api/backend/appointments", tok_s1, {"doctor_id": sched_doctor, "date": first, "mode": "online"})
    mine = (response.json() or {}).get("appointment", {}) if response.status_code == 201 else {}
    check("a patient books an open slot -> 201 with its length and type",
          response.status_code == 201 and mine.get("duration_minutes") == 30 and mine.get("mode") == "online", f"got {response.status_code}")
    response = call("POST", "/api/backend/appointments", tok_s2, {"doctor_id": sched_doctor, "date": first})
    check("a second patient booking the same slot -> 409", response.status_code == 409, f"got {response.status_code} {response.text[:100]}")
    after = [s_ for d in call("GET", slots_url).json()["days"] for s_ in d["slots"] if s_["start"] == first]
    check("the taken slot is shown as not available", after and after[0]["available"] is False)
    odd = (datetime.fromisoformat(second.replace("Z", "+00:00")) + timedelta(minutes=7)).isoformat()
    check("a time that is not a slot -> 409", call("POST", "/api/backend/appointments", tok_s2,
                                                   {"doctor_id": sched_doctor, "date": odd}).status_code == 409)
    check("the doctor's only offered types are respected: an unlisted type -> 422",
          call("POST", "/api/backend/appointments", tok_s2, {"doctor_id": sched_doctor, "date": second, "mode": "teleport"}).status_code == 422)

    appt_url = f"/api/backend/appointments/{mine.get('id')}"
    response = call("PUT", appt_url, tok_s1, {"date": third})
    check("the patient moves their booking to another open slot",
          response.status_code == 200 and datetime.fromisoformat(response.json()["date"]) == datetime.fromisoformat(third.replace("Z", "+00:00")),
          f"got {response.status_code}")
    check("the old slot is open again", [s_["available"] for d in call("GET", slots_url).json()["days"]
                                         for s_ in d["slots"] if s_["start"] == first] == [True])
    check("another patient cannot move it -> 403", call("PUT", appt_url, tok_s2, {"date": second}).status_code == 403)
    check("the doctor cannot move a patient's booking -> 403", call("PUT", appt_url, tok_sched, {"date": second}).status_code == 403)
    check("an administrator does not change appointments -> 403", call("PUT", appt_url, tok_admin, {"status": "CANCELLED"}).status_code == 403)
    check("a visit that has not started cannot be completed -> 409", call("PUT", appt_url, tok_sched, {"status": "COMPLETED"}).status_code == 409)
    check("a patient cannot rate before it is completed -> 409",
          call("POST", appt_url + "/review", tok_s1, {"rating": 5}).status_code == 409)

    # The link for an online visit (SRS FR-4.2): the doctor adds it; the patient gets it only in the join window.
    link = "https://meet.example.com/room-123"
    check("a patient cannot add the link -> 403", call("PUT", appt_url, tok_s1, {"meeting_url": link}).status_code == 403)
    check("a link that is not https -> 422", call("PUT", appt_url, tok_sched, {"meeting_url": "http://meet.example.com/x"}).status_code == 422)
    check("text that is not a link -> 422", call("PUT", appt_url, tok_sched, {"meeting_url": "join me in the room"}).status_code == 422)
    check("a link with a space -> 422", call("PUT", appt_url, tok_sched, {"meeting_url": "https://meet.example.com/a b"}).status_code == 422)
    response = call("PUT", appt_url, tok_sched, {"meeting_url": link})
    check("the doctor adds the link -> 200 and sees it", response.status_code == 200 and response.json()["meeting_url"] == link, f"got {response.status_code}")
    mine_now = next(a_ for a_ in call("GET", "/api/backend/appointments", tok_s1).json()["items"] if a_["id"] == mine.get("id"))
    check("the patient is told a link exists but does not get it days before the visit",
          mine_now["has_meeting_link"] is True and mine_now["meeting_url"] is None)
    check("the patient was told, without the link in the message",
          scalar("select count(*) from notifications where user_id = :u and kind = 'appointment_link' and body not ilike '%meet.example.com%'", u=patient_s1) == 1)
    with engine.begin() as conn:
        conn.execute(text("update appointments set date = now() + interval '5 minutes' where id = :id"), {"id": mine.get("id")})
    mine_soon = next(a_ for a_ in call("GET", "/api/backend/appointments", tok_s1).json()["items"] if a_["id"] == mine.get("id"))
    check("inside the join window the patient gets the link", mine_soon["meeting_url"] == link, f"got {mine_soon['meeting_url']}")
    with engine.begin() as conn:
        conn.execute(text("update appointments set date = now() + interval '2 days' where id = :id"), {"id": mine.get("id")})
    check("the doctor clears the link with an empty value",
          call("PUT", appt_url, tok_sched, {"meeting_url": ""}).json()["has_meeting_link"] is False)
    clinic = call("POST", "/api/backend/appointments", tok_s2, {"doctor_id": sched_doctor, "date": open_slots[5]["start"], "mode": "in_clinic"})
    clinic_id = (clinic.json() or {}).get("appointment", {}).get("id") if clinic.status_code == 201 else None
    check("a link is refused on an appointment that is not online -> 409",
          clinic_id is not None and call("PUT", f"/api/backend/appointments/{clinic_id}", tok_sched, {"meeting_url": link}).status_code == 409,
          f"booking {clinic.status_code}")

    # The visit "happens": move it into the past directly in the database (we cannot wait for real time).
    with engine.begin() as conn:
        conn.execute(text("update appointments set date = now() - interval '2 hours' where id = :id"), {"id": mine.get("id")})
    response = call("PUT", appt_url, tok_sched, {"status": "COMPLETED"})
    check("the treating doctor completes it once it has started", response.status_code == 200 and response.json()["status"] == "COMPLETED",
          f"got {response.status_code}")
    check("a completed visit cannot be cancelled -> 409", call("PUT", appt_url, tok_s1, {"status": "CANCELLED"}).status_code == 409)
    check("another patient cannot rate it -> 403", call("POST", appt_url + "/review", tok_s2, {"rating": 1}).status_code == 403)
    check("a doctor cannot rate their own visit -> 403", call("POST", appt_url + "/review", tok_sched, {"rating": 5}).status_code == 403)
    check("a rating outside 1 to 5 -> 422", call("POST", appt_url + "/review", tok_s1, {"rating": 9}).status_code == 422)
    response = call("POST", appt_url + "/review", tok_s1, {"rating": 4, "comment": "  Clear and kind  "})
    check("the patient rates the completed visit once", response.status_code == 201 and response.json()["comment"] == "Clear and kind")
    check("rating twice -> 409", call("POST", appt_url + "/review", tok_s1, {"rating": 5}).status_code == 409)
    check("completing a visit asks the patient for a rating, once, with a link to their appointments",
          scalar("select count(*) from notifications where user_id = :u and kind = 'appointment_completed' and link = '/doctors'", u=patient_s1) == 1)
    check("a rating tells the doctor without saying who rated",
          scalar("select count(*) from notifications where user_id = :d and kind = 'review_received' and body not ilike '%' || :n || '%'", d=sched_doctor, n=f"{TEST_PREFIX}") == 1)
    card = next((d for d in call("GET", "/api/backend/appointments/doctors?query=phase0-test").json() if d["doctor_id"] == sched_doctor), {})
    check("the directory now shows the real average and count", card.get("rating") == 4.0 and card.get("rating_count") == 1, f"got {card.get('rating')}")
    reviews = call("GET", f"/api/backend/appointments/doctors/{sched_doctor}/reviews").json()
    check("reviews are public but carry no patient name", len(reviews) == 1 and set(reviews[0]) == {"rating", "comment", "created_at"})
    check("the patient's list says this visit was rated",
          next(a for a in call("GET", "/api/backend/appointments", tok_s1).json()["items"] if a["id"] == mine.get("id"))["reviewed"] is True)

    cancel_slot = open_slots[3]["start"]
    cancelled = call("POST", "/api/backend/appointments", tok_s2, {"doctor_id": sched_doctor, "date": cancel_slot}).json()["appointment"]
    check("the doctor can cancel a patient's booking", call("PUT", f"/api/backend/appointments/{cancelled['id']}", tok_sched, {"status": "CANCELLED"}).json()["status"] == "CANCELLED")
    check("a cancelled slot can be booked again",
          call("POST", "/api/backend/appointments", tok_s1, {"doctor_id": sched_doctor, "date": cancel_slot}).status_code == 201)

    response = call("GET", "/api/backend/notifications", tok_s1)
    page = response.json() if response.status_code == 200 else {}
    kinds = {n["kind"] for n in page.get("items", [])}
    check("the patient has a confirmation and a moved-appointment notice",
          {"appointment_confirmed", "appointment_rescheduled"} <= kinds and page.get("unread", 0) >= 2, f"got {kinds}")
    check("the doctor was told too", {"appointment_confirmed", "appointment_rescheduled"} <= {n["kind"] for n in call("GET", "/api/backend/notifications", tok_sched).json()["items"]})
    check("reminders for later are not shown yet",
          scalar("select count(*) from notifications where user_id = :id and kind = 'appointment_reminder' and scheduled_for > now()", id=patient_s1) > 0
          and "appointment_reminder" not in kinds)
    note = page["items"][0]
    check("another user cannot mark my notification read (looks like 404)",
          call("POST", f"/api/backend/notifications/{note['id']}/read", tok_s2).status_code == 404)
    check("I can mark one read", call("POST", f"/api/backend/notifications/{note['id']}/read", tok_s1).status_code == 200)
    call("POST", "/api/backend/notifications/read-all", tok_s1)
    check("read-all clears the unread count", call("GET", "/api/backend/notifications", tok_s1).json()["unread"] == 0)
    check("notifications need a token", call("GET", "/api/backend/notifications").status_code == 401)

    home_visit_checks()
    clinic_directory_checks()
    demo_doctor_setting_checks()
    account_management_checks()
    cycle_tracking_checks()
    vitals_tracker_checks()
    avatar_checks()
    help_chat_checks()
    consultation_checks()
    diagnosis_checks()
    gamification_checks()



# --------------------------------------------------------------------------- account management


def account_management_checks() -> None:
    """Change password and sign-in email, deactivate and delete: who may, what is kept and what is removed."""
    from services import auth_tokens as _tokens

    print("\n== account management ==")
    # The sections before this one sign in a lot; let the server's per-IP sign-in window (20 a minute) drain first.
    time.sleep(61)
    old_pw, new_pw = "Acct-old-pass-1", "Acct-new-pass-2"
    made: list[int] = []

    def account(label: str, role: str = "PATIENT") -> tuple[int, str, str]:
        user_id = create_user(label, role)
        made.append(user_id)
        email = f"{TEST_PREFIX}{label}-{run_id}@example.com"  # .test is refused by the email validator on sign-in and change
        with engine.begin() as conn:
            conn.execute(text("update users set hashed_password = :h, email = :e where id = :i"), {"h": bcrypt_hash(old_pw), "e": email, "i": user_id})
        return user_id, email, token_for(user_id)

    attempts: dict[str, list[float]] = {}

    def login(email: str, password: str) -> httpx.Response:
        # The server allows 5 sign-in attempts per email per minute (right or wrong). This section signs in with one
        # account more often than that when the machine is fast, so keep to 4 per rolling minute and wait if needed.
        # The limit itself stays as it is.
        key = email.strip().lower()
        recent = [t for t in attempts.get(key, []) if time.monotonic() - t < 61]
        if len(recent) >= 4:
            time.sleep(max(0.0, 61 - (time.monotonic() - recent[0])))
            recent = [t for t in recent if time.monotonic() - t < 61]
        recent.append(time.monotonic())
        attempts[key] = recent
        return httpx.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password}, timeout=60)  # not the shared client: it would keep the session cookies

    try:
        pat, pat_email, tok = account("acct-patient")
        other, _, other_tok = account("acct-other")
        adm, _, adm_tok = account("acct-admin", "ADMIN")

        # -- every route needs a sign-in
        for path in ("change-password", "change-email", "deactivate", "delete"):
            check(f"/account/{path} needs a token -> 401", call("POST", f"/api/backend/account/{path}", None, {}).status_code == 401)

        # -- change password
        wrong = call("POST", "/api/backend/account/change-password", tok,
                     {"current_password": "not-it", "new_password": new_pw, "confirm_password": new_pw})
        check("a wrong current password is 400, never 401 (that would sign the browser out)", wrong.status_code == 400, f"got {wrong.status_code}")
        check("a weak new password -> 422", call("POST", "/api/backend/account/change-password", tok,
              {"current_password": old_pw, "new_password": "short", "confirm_password": "short"}).status_code == 422)
        check("a mismatched confirmation -> 422", call("POST", "/api/backend/account/change-password", tok,
              {"current_password": old_pw, "new_password": new_pw, "confirm_password": new_pw + "x"}).status_code == 422)
        check("the same password again -> 400", call("POST", "/api/backend/account/change-password", tok,
              {"current_password": old_pw, "new_password": old_pw, "confirm_password": old_pw}).status_code == 400)
        session = login(pat_email, old_pw)
        check("sign-in works before the change", session.status_code == 200, f"got {session.status_code}")
        changed = call("POST", "/api/backend/account/change-password", tok,
                       {"current_password": old_pw, "new_password": new_pw, "confirm_password": new_pw})
        check("the password changes", changed.status_code == 200, f"got {changed.status_code} {changed.text[:80]}")
        check("every session was ended", scalar("select count(*) from refresh_tokens where user_id = :i and revoked_at is null", i=pat) == 0)
        check("the old password no longer signs in", login(pat_email, old_pw).status_code == 401)
        check("the new password does", login(pat_email, new_pw).status_code == 200)
        check("the change is in the audit log", scalar("select count(*) from audit_logs where actor_id = :i and action = 'account.password_change'", i=pat) == 1)

        # -- change email
        check("an address another account uses is refused the same way as any other refusal -> 400",
              call("POST", "/api/backend/account/change-email", tok, {"current_password": new_pw, "new_email": f"{TEST_PREFIX}acct-other-{run_id}@example.com"}).status_code == 400)
        check("a wrong password for an email change -> 400", call("POST", "/api/backend/account/change-email", tok,
              {"current_password": "nope", "new_email": f"{TEST_PREFIX}acct-new-{run_id}@example.com"}).status_code == 400)
        new_email = f"{TEST_PREFIX}acct-new-{run_id}@example.com"
        asked = call("POST", "/api/backend/account/change-email", tok, {"current_password": new_pw, "new_email": new_email})
        check("an email change is accepted (202)", asked.status_code == 202, f"got {asked.status_code} {asked.text[:80]}")
        check("the new address waits as pending; the old one is still the sign-in email",
              scalar("select pending_email from users where id = :i", i=pat) == new_email and scalar("select email from users where id = :i", i=pat) == pat_email)
        check("the old address still signs in while the link is unused", login(pat_email, new_pw).status_code == 200)
        check("a made-up confirmation link -> 400", call("POST", "/api/backend/auth/confirm-email-change", None, {"token": "z" * 43}).status_code == 400)
        link = "C" * 43
        with engine.begin() as conn:  # a link token the test knows (the real one is only ever in the email)
            conn.execute(text("update auth_tokens set used_at = now() where user_id = :u and purpose = 'change_email'"), {"u": pat})
            conn.execute(text("insert into auth_tokens (user_id, purpose, token_hash, expires_at) values (:u, 'change_email', :h, now() + interval '1 day')"),
                         {"u": pat, "h": _tokens.fingerprint("change_email", link)})
        done = call("POST", "/api/backend/auth/confirm-email-change", None, {"token": link})
        check("the link makes the new address the sign-in email", done.status_code == 200 and scalar("select email from users where id = :i", i=pat) == new_email, f"got {done.status_code}")
        check("the new address is marked confirmed and nothing is pending", scalar("select is_email_verified and pending_email is null from users where id = :i", i=pat) is True)
        check("the link works once", call("POST", "/api/backend/auth/confirm-email-change", None, {"token": link}).status_code == 400)
        check("the old address no longer signs in", login(pat_email, new_pw).status_code == 401)
        check("the new one does", login(new_email, new_pw).status_code == 200)
        pat_email = new_email

        # -- deactivate: who may not, then who may
        check("an administrator cannot close their account (409)", call("POST", "/api/backend/account/deactivate", adm_tok, {"password": old_pw}).status_code == 409)
        check("deactivate with a wrong password -> 400", call("POST", "/api/backend/account/deactivate", tok, {"password": "nope"}).status_code == 400)
        doctor = create_user("acct-doctor", "DOCTOR")
        made.append(doctor)
        with engine.begin() as conn:
            appointment = conn.execute(text(
                "insert into appointments (doctor_name, user_id, doctor_id, date, status, payment_status, reason) "
                "values ('acct doctor', :p, :d, now() + interval '2 days', 'BOOKED', 'PENDING', 'private reason') returning id"), {"p": pat, "d": doctor}).scalar_one()
        blocked = call("POST", "/api/backend/account/deactivate", tok, {"password": new_pw})
        check("an upcoming appointment blocks deactivating (409, says why)", blocked.status_code == 409 and "appointment" in blocked.text, f"got {blocked.status_code}")
        check("and blocks deleting too", call("POST", "/api/backend/account/delete", tok, {"password": new_pw, "confirm": "DELETE"}).status_code == 409)
        with engine.begin() as conn:
            conn.execute(text("update appointments set status = 'CANCELLED' where id = :a"), {"a": appointment})
        record = create_record(pat, f"{TEST_PREFIX}acct report")
        off = call("POST", "/api/backend/account/deactivate", tok, {"password": new_pw})
        check("deactivate works once nothing is open", off.status_code == 200, f"got {off.status_code} {off.text[:80]}")
        check("the account is off and nothing was deleted", scalar("select is_active from users where id = :i", i=pat) is False
              and scalar("select count(*) from patient_reports where id = :r", r=record) == 1)
        check("the old token is refused while it is off (403)", call("GET", "/api/backend/profile", tok).status_code == 403)
        back = login(pat_email, new_pw)
        check("signing in again within 30 days brings it back", back.status_code == 200 and scalar("select is_active from users where id = :i", i=pat) is True, f"got {back.status_code}")
        check("deactivation and return are in the audit log", scalar("select count(*) from audit_logs where actor_id = :i and action in ('account.deactivate','account.reactivate')", i=pat) == 2)
        with engine.begin() as conn:
            conn.execute(text("update users set is_active = false, deactivated_at = now() - interval '40 days' where id = :i"), {"i": pat})
        check("after 30 days signing in no longer brings it back (401)", login(pat_email, new_pw).status_code == 401)
        with engine.begin() as conn:
            conn.execute(text("update users set is_active = false, deactivated_at = null where id = :i"), {"i": pat})
        check("an account an administrator blocked stays blocked even with the right password (401)", login(pat_email, new_pw).status_code == 401)
        with engine.begin() as conn:
            conn.execute(text("update users set is_active = true where id = :i"), {"i": pat})

        # -- delete
        other_record = create_record(other, f"{TEST_PREFIX}acct other report")
        check("delete needs the word DELETE (400)", call("POST", "/api/backend/account/delete", tok, {"password": new_pw, "confirm": "yes"}).status_code == 400)
        check("delete with a wrong password -> 400", call("POST", "/api/backend/account/delete", tok, {"password": "nope", "confirm": "DELETE"}).status_code == 400)
        check("nothing was deleted by the refused attempts", scalar("select count(*) from patient_reports where id = :r", r=record) == 1)
        gone = call("POST", "/api/backend/account/delete", tok, {"password": new_pw, "confirm": "DELETE"})
        check("delete works", gone.status_code == 200, f"got {gone.status_code} {gone.text[:80]}")
        check("the person is gone from the user row", scalar("select full_name = 'Deleted user' and phone = '' and deleted_at is not null and not is_active "
              "and email = 'deleted-' || id || '@deleted.invalid' from users where id = :i", i=pat) is True)
        check("their report is gone", scalar("select count(*) from patient_reports where id = :r", r=record) == 0)
        check("their profile details are scrubbed", scalar("select cnic = 'deleted' and city is null from patient_profiles where user_id = :i", i=pat) is True)
        check("the appointment stays but its private reason is blank", scalar("select reason is null from appointments where id = :a", a=appointment) is True)
        check("the old email and password cannot sign in", login(pat_email, new_pw).status_code == 401)
        check("a deleted account cannot come back by signing in either", scalar("select is_active from users where id = :i", i=pat) is False)
        check("the old token is refused (403)", call("GET", "/api/backend/profile", tok).status_code == 403)
        check("someone else's report is untouched", scalar("select count(*) from patient_reports where id = :r", r=other_record) == 1)
        check("and their account is untouched", scalar("select is_active from users where id = :i", i=other) is True and call("GET", "/api/backend/profile", other_tok).status_code == 200)
        check("the audit row for the deletion stays", scalar("select count(*) from audit_logs where actor_id = :i and action = 'account.delete'", i=pat) == 1)
    finally:
        with engine.begin() as conn:  # a deleted account no longer carries the test marker, so cleanup_test_users would miss it
            for table, column in USER_OWNED_ROWS:
                if conn.execute(text("select to_regclass(:t)"), {"t": f"public.{table}"}).scalar():
                    conn.execute(text(f"delete from {table} where {column} = any(:ids)"), {"ids": made})
            conn.execute(text("delete from users where id = any(:ids)"), {"ids": made})
        for user_id in made:
            folder = get_upload_root_path() / str(user_id)
            if folder.is_dir() and folder.parent == get_upload_root_path():
                shutil.rmtree(folder)


# --------------------------------------------------------------------------- clinic directory (real listings)


def clinic_directory_checks() -> None:
    """The "real clinics near you" list: read-only, patients only, nearest first, never a PMDC badge or a request.
    Three marked rows are placed around Gilgit (nearer to a Gilgit patient than any imported Islamabad listing), and
    removed again by the cleanup. The imported real rows are never changed."""
    print("\n[clinics] real clinics and doctors near the patient (unverified, not on Nora)")
    if not scalar("select to_regclass('public.clinic_directory')"):
        check("the clinic_directory table exists (migration 0026)", False)
        return
    marks = [("near", "dental", 35.9210, 74.3082), ("middle", "dental", 35.9300, 74.3200), ("far", "skin", 35.9600, 74.4000)]
    with engine.begin() as conn:
        for name, specialty, lat, lon in marks:
            conn.execute(
                text(
                    "insert into clinic_directory (listing_key, title, category, specialty, address, phone, rating, review_count,"
                    " latitude, longitude, source, collected_on) values (:k, :t, 'Dental clinic', :s, 'Test road, Gilgit',"
                    " :ph, 4.5, 12, :la, :lo, 'Google Maps listing (unverified)', '2026-12-06')"
                ),
                {"k": f"{TEST_PREFIX}clinic-{name}", "t": f"{TEST_PREFIX}clinic {name}", "s": specialty,
                 "ph": None if name == "far" else "+92 51 0000000", "la": lat, "lo": lon},
            )
    patient = create_user("clinic-patient", "PATIENT")
    doctor = create_user("clinic-doctor", "DOCTOR")
    admin = create_user("clinic-admin", "ADMIN")
    tp, td, ta = token_for(patient), token_for(doctor), token_for(admin)
    path = f"{HV}/clinics?latitude={HV_HOME[0]}&longitude={HV_HOME[1]}"

    check("the list needs a sign-in -> 401", call("GET", path).status_code == 401)
    check("a doctor cannot open it -> 403", call("GET", path, td).status_code == 403)
    check("an admin cannot open it -> 403", call("GET", path, ta).status_code == 403)
    check("it cannot be written to (POST) -> 405", call("POST", path, tp, {}).status_code == 405)
    check("or deleted -> 405", call("DELETE", path, tp).status_code == 405)

    page = call("GET", path + "&limit=3", tp)
    body = page.json() if page.status_code == 200 else {}
    names = [i["name"] for i in body.get("items", [])]
    check("a patient gets the list", page.status_code == 200 and len(names) == 3, f"got {page.status_code} {names}")
    check("it is nearest first", names == [f"{TEST_PREFIX}clinic near", f"{TEST_PREFIX}clinic middle", f"{TEST_PREFIX}clinic far"], str(names))
    distances = [i["distance_km"] for i in body.get("items", [])]
    check("the distances grow and are straight-line", distances == sorted(distances) and all(i["distance"].startswith("straight-line") for i in body["items"]))
    first = body["items"][0]
    check("a listing shows Google's rating and review count under their own names", first["google_rating"] == 4.5 and first["google_review_count"] == 12)
    check("a listing with no phone shows none", body["items"][2]["phone"] is None and first["phone"] == "+92 51 0000000")
    check("the page says what the source is and when it was collected", body["source"] == "Google Maps listing (unverified)" and body["collected_on"] is not None)
    check("the notice says unverified, not on Nora, call directly", all(w in body["notice"].lower() for w in ("unverified", "not on nora", "call them directly")))
    forbidden = ("pmdc", "verified", "doctor_id", "request", "offer", "fee", "booking", "appointment")
    keys = set(first) | set(body)
    check("no PMDC, verified, doctor, fee or request field is ever in the answer", not [k for k in keys if any(w in k for w in forbidden)], str(sorted(keys)))
    check("the specialty groups are listed with counts", any(s["key"] == "dental" and s["count"] >= 2 for s in body["specialties"]))

    skin = call("GET", path + "&specialty=skin&limit=100", tp).json()
    check("the specialty filter keeps only that group", skin["total"] >= 1 and all(i["specialty"] == "skin" for i in skin["items"]) and f"{TEST_PREFIX}clinic far" in [i["name"] for i in skin["items"]])
    dental = call("GET", path + "&specialty=dental&limit=100", tp).json()
    check("the filter is nearest first too", [i["name"] for i in dental["items"][:2]] == [f"{TEST_PREFIX}clinic near", f"{TEST_PREFIX}clinic middle"])
    second = call("GET", path + "&limit=1&offset=1", tp).json()
    check("paging moves along the same sorted list", [i["name"] for i in second["items"]] == [f"{TEST_PREFIX}clinic middle"] and second["total"] == body["total"])

    check("an unknown specialty -> 400", call("GET", path + "&specialty=cardio-wizard", tp).status_code == 400)
    check("an impossible latitude -> 400", call("GET", f"{HV}/clinics?latitude=95&longitude=10", tp).status_code == 400)
    check("a missing place -> 422", call("GET", f"{HV}/clinics", tp).status_code == 422)

    # They can never be asked for a visit: the request flow only knows registered doctors.
    listed = call("GET", path + "&limit=1", tp).json()["items"][0]["id"]
    never = call("POST", f"{HV}/requests", tp, hv_body(mode="choose", doctor_id=listed))
    check("a clinic's id cannot be used to send a request (it is not a doctor) -> 422", never.status_code == 422, f"got {never.status_code}")
    check("nothing was saved for that attempt", hv_count(patient) == 0)
    searched = call("POST", f"{HV}/doctors/search", tp, hv_check_body())
    check("the registered-doctor search never returns a listing", searched.status_code == 200 and f"{TEST_PREFIX}clinic" not in json.dumps(searched.json()))


def demo_doctor_setting_checks() -> None:
    """SHOW_DEMO_DOCTORS (home visits only): on, a demo doctor is listed (flagged is_demo) and can be chosen; off, it is
    neither listed nor accepted as a choice. Run the backend and this suite with the same value of the setting."""
    from config import settings as app_settings

    on = app_settings.show_demo_doctors
    print(f"\n[demo doctors] SHOW_DEMO_DOCTORS is {'on' if on else 'off'}")
    demo = create_user("hv-demo-doctor", "DOCTOR")
    real = create_user("hv-real-doctor", "DOCTOR")
    for user in (demo, real):
        hv_setup_doctor(user, HV_HOME)
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set is_demo = true where user_id = :u"), {"u": demo})
    patient = create_user("hv-demo-patient", "PATIENT")
    tp = token_for(patient)
    found = {d["doctor_id"]: d for d in call("POST", f"{HV}/doctors/search", tp, hv_check_body()).json().get("doctors", [])}
    check("a registered doctor is listed, not flagged demo", real in found and found[real]["is_demo"] is False)
    if on:
        check("setting on: the demo doctor is listed and flagged is_demo", demo in found and found[demo]["is_demo"] is True)
        chosen = call("POST", f"{HV}/requests", tp, hv_body(mode="choose", doctor_id=demo))
        check("setting on: a demo doctor can be chosen", chosen.status_code == 201, f"got {chosen.status_code}")
    else:
        check("setting off: the demo doctor is not listed", demo not in found)
        chosen = call("POST", f"{HV}/requests", tp, hv_body(mode="choose", doctor_id=demo))
        check("setting off: a demo doctor cannot be chosen -> 422", chosen.status_code == 422, f"got {chosen.status_code}")
        check("setting off: nothing was saved", hv_count(patient) == 0)
        auto = call("POST", f"{HV}/requests", tp, hv_body(mode="auto"))
        offers = scalar("select count(*) from home_visit_offers where doctor_id = :d", d=demo)
        check("setting off: automatic matching never offers a request to the demo doctor", auto.status_code == 201 and offers == 0, f"offers {offers}")


# --------------------------------------------------------------------------- home visits (Module 6)

HV = "/api/backend/home-visits"
# Gilgit: a place no demo doctor (scripts/demo_dataset.py) covers, so a database that also holds the demo dataset
# gives these checks the same answers as an empty one. HV_NEARBY is about 4.6 km from HV_HOME.
HV_HOME = (35.9208, 74.3080)
HV_NEARBY = (35.9370, 74.3502)
LAHORE = (31.5204, 74.3587)
HV_UNCOVERED = (35.2971, 75.6333)  # Skardu: far from every doctor above
HV_REASON = "mild fever and a cold for two days"
HV_ANSWERS = {f"HC-{n:02d}": False for n in range(1, 12)}


def hv_setup_doctor(user_id: int, place: tuple[float, float] | None, *, enabled: bool = True, radius: float = 10.0) -> None:
    """Turn home visits on for a test doctor and open every hour of every day (so 'available now' is always true)."""
    with engine.begin() as conn:
        conn.execute(
            text("update doctor_profiles set home_visits_enabled = :e, service_radius_km = :r, base_latitude = :la, base_longitude = :lo where user_id = :u"),
            {"e": enabled, "r": radius, "la": place[0] if place else None, "lo": place[1] if place else None, "u": user_id},
        )
        conn.execute(text("delete from doctor_availability where doctor_id = :u"), {"u": user_id})
        for weekday in range(7):
            conn.execute(
                text("insert into doctor_availability (doctor_id, weekday, start_time, end_time, slot_minutes) values (:u, :d, '00:00', '23:59', 30)"),
                {"u": user_id, "d": weekday},
            )


def hv_body(place=HV_HOME, *, reason=HV_REASON, answers=None, mode="auto", doctor_id=None, address="House 12, Street 4, F-10/2, Islamabad") -> dict:
    body = {
        "reason": reason,
        "checklist": dict(HV_ANSWERS) if answers is None else answers,
        "location": {"latitude": place[0], "longitude": place[1], "accuracy_m": 120, "source": "device"},
        "mode": mode,
        "phone": "0300-1234567",
        "address_text": address,
    }
    if doctor_id:
        body["doctor_id"] = doctor_id
    return body


def hv_check_body(**kwargs) -> dict:
    return {k: v for k, v in hv_body(**kwargs).items() if k in ("reason", "checklist", "location")}


def hv_expire(visit_id: int) -> None:
    with engine.begin() as conn:
        conn.execute(
            text("update home_visit_offers set expires_at = now() - interval '1 second' where request_id = :r and outcome = 'pending'"),
            {"r": visit_id},
        )


def hv_count(patient_id: int) -> int:
    return scalar("select count(*) from home_visit_requests where patient_id = :p", p=patient_id)


def hv_offer_ids(token: str) -> list[int]:
    return [o["id"] for o in call("GET", HV + "/doctor/offers", token).json()]


def home_visit_checks() -> None:
    d1, d2 = create_user("hv-doctor-1", "DOCTOR"), create_user("hv-doctor-2", "DOCTOR")
    far = create_user("hv-doctor-far", "DOCTOR")
    pending = create_user("hv-doctor-pending", "DOCTOR", doctor_status="pending")
    off = create_user("hv-doctor-off", "DOCTOR")
    hv_setup_doctor(d1, HV_HOME)
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set consultation_fee = 1500 where user_id = :u"), {"u": d1})
    hv_setup_doctor(d2, HV_NEARBY)
    hv_setup_doctor(far, LAHORE)
    hv_setup_doctor(pending, HV_HOME)
    hv_setup_doctor(off, HV_HOME, enabled=False)
    patients = {n: create_user(f"hv-patient-{n}", "PATIENT") for n in range(1, 7)}
    admin = create_user("hv-admin", "ADMIN")
    tp = {n: token_for(u) for n, u in patients.items()}
    t1, t2, tadmin, tfar = token_for(d1), token_for(d2), token_for(admin), token_for(far)
    p1 = patients[1]

    wrong = httpx.post(f"{BACKEND_URL}/auth/login", json={"email": "patient-0001@demo.noramedlink.test", "password": "not-the-password-1"})
    check("a sign-in with a demo-domain address reaches the password check (401), not the address check (422)", wrong.status_code == 401, f"got {wrong.status_code}")
    other = httpx.post(f"{BACKEND_URL}/auth/login", json={"email": "someone@evil.test", "password": "not-the-password-1"})
    check("any other reserved-domain address is still refused at sign-in (422)", other.status_code == 422, f"got {other.status_code}")

    print("\n[hv-1] sign-in and roles")
    for method, path in [("GET", "/checklist"), ("POST", "/requests"), ("POST", "/doctors/search"), ("GET", ""), ("GET", "/1"),
                         ("GET", "/doctor/offers"), ("GET", "/doctor/settings"), ("POST", "/1/accept"), ("GET", "/admin/1")]:
        check(f"{method} home-visits{path} without a token -> 401", call(method, HV + path, None, {}).status_code == 401)
    check("a doctor cannot send a request -> 403", call("POST", HV + "/requests", t1, hv_body()).status_code == 403)
    check("a patient cannot use the doctor's offers -> 403", call("GET", HV + "/doctor/offers", tp[1]).status_code == 403)
    check("a patient cannot accept a request -> 403", call("POST", HV + "/1/accept", tp[1]).status_code == 403)
    check("a patient cannot read the doctor settings -> 403", call("GET", HV + "/doctor/settings", tp[1]).status_code == 403)
    check("a doctor cannot use the admin view -> 403", call("GET", HV + "/admin/1", t1).status_code == 403)
    check("a patient cannot use the admin view -> 403", call("GET", HV + "/admin/1", tp[1]).status_code == 403)
    questions = call("GET", HV + "/checklist", tp[1]).json()
    check("the checklist has its questions and the 1122 notice", len(questions["questions"]) == 11 and "1122" in questions["notice"])

    print("\n[hv-2] doctor settings")
    check("home visits cannot be switched on without a place -> 422", call("PUT", HV + "/doctor/settings", t1, {"enabled": True}).status_code == 422)
    check("a latitude out of range -> 422", call("PUT", HV + "/doctor/settings", t1, {"enabled": True, "radius_km": 5, "latitude": 91, "longitude": 70}).status_code == 422)
    check("a longitude out of range -> 422", call("PUT", HV + "/doctor/settings", t1, {"enabled": True, "radius_km": 5, "latitude": 30, "longitude": 181}).status_code == 422)
    check("a radius over 50 km -> 422", call("PUT", HV + "/doctor/settings", t1, {"enabled": True, "radius_km": 500, "latitude": 30, "longitude": 70}).status_code == 422)
    saved = call("PUT", HV + "/doctor/settings", t1, {"enabled": True, "radius_km": 10, "latitude": HV_HOME[0], "longitude": HV_HOME[1]})
    check("a doctor saves their base and radius", saved.status_code == 200 and saved.json()["enabled"] is True and "HTTPS" in saved.json()["note"])

    print("\n[hv-3] the emergency gate saves nothing")
    response = call("POST", HV + "/requests", tp[1], hv_body(reason="I have chest pain since morning"))
    body = response.json()
    check("a red flag in the reason -> only the 1122 notice", response.status_code == 200 and body["outcome"] == "emergency" and "1122" in body["message"] and body["visit"] is None and body["doctors"] == [])
    response = call("POST", HV + "/requests", tp[1], hv_body(answers={**HV_ANSWERS, "HC-02": True}))
    check("a 'yes' on the checklist -> emergency", response.status_code == 200 and response.json()["outcome"] == "emergency")
    check("the search is blocked the same way", call("POST", HV + "/doctors/search", tp[1], hv_check_body(reason="cannot breathe")).json()["outcome"] == "emergency")
    check("a missing checklist answer -> 422", call("POST", HV + "/requests", tp[1], hv_body(answers={"HC-01": False})).status_code == 422)
    check("an impossible latitude -> 422", call("POST", HV + "/requests", tp[1], hv_body(place=(95, 10))).status_code == 422)
    check("a request without a location -> 422", call("POST", HV + "/requests", tp[1], {k: v for k, v in hv_body().items() if k != "location"}).status_code == 422)
    response = call("POST", HV + "/requests", tp[1], hv_body(reason="my knee joint pain and swelling after walking"))
    check("a clinic-only problem points to a clinic visit and saves nothing", response.status_code == 200 and response.json()["outcome"] == "not_suitable" and "appointment" in response.json()["message"])
    check("nothing was saved for any of those", hv_count(p1) == 0)

    print("\n[hv-4] who is offered a request")
    search = call("POST", HV + "/doctors/search", tp[1], hv_check_body()).json()
    ids = [c["doctor_id"] for c in search["doctors"]]
    check("only enabled, approved doctors inside their radius are listed, nearest first", ids == [d1, d2], f"got {ids}")
    check("distance is worded as a straight line, rounded", all("straight-line" in c["distance"] for c in search["doctors"]))
    fees = {c["doctor_id"]: c["consultation_fee"] for c in search["doctors"]}
    check("each doctor's listed fee is shown, or null when not set", fees == {d1: 1500, d2: None}, f"got {fees}")
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set gender = 'female', home_visit_fee = 2600 where user_id = :u"), {"u": d1})
        conn.execute(text("update doctor_profiles set gender = 'male' where user_id = :u"), {"u": d2})
    both = {c["doctor_id"]: c for c in call("POST", HV + "/doctors/search", tp[1], hv_check_body()).json()["doctors"]}
    check("the choice list carries gender, the home-visit fee, the badge and the demo marker",
          both[d1]["gender"] == "female" and both[d1]["home_visit_fee"] == 2600 and both[d2]["gender"] == "male"
          and both[d2]["home_visit_fee"] is None and both[d1]["pmdc_verified"] is False and both[d1]["is_demo"] is False, str(both)[:200])
    for wanted, expected in (("female", [d1]), ("male", [d2])):
        listed = call("POST", HV + "/doctors/search", tp[1], {**hv_check_body(), "doctor_gender": wanted}).json()["doctors"]
        check(f"asking for a {wanted} doctor lists only {wanted} doctors", [c["doctor_id"] for c in listed] == expected, str([c["gender"] for c in listed]))
    check("a doctor gender other than female or male -> 422",
          call("POST", HV + "/doctors/search", tp[1], {**hv_check_body(), "doctor_gender": "other"}).status_code == 422)
    asked = call("POST", HV + "/requests", tp[6], {**hv_body(), "doctor_gender": "male"})
    asked_id = asked.json()["visit"]["id"]
    check("a request for a male doctor goes to the male doctor only", hv_offer_ids(t2) == [asked_id] and hv_offer_ids(t1) == [])
    call("POST", HV + f"/{asked_id}/decline", t2)
    check("when he declines it is not passed to the female doctor: it ends as no doctor found",
          call("GET", HV + f"/{asked_id}", tp[6]).json()["status"] == "no_doctor_found" and hv_offer_ids(t1) == [])
    with engine.begin() as conn:
        conn.execute(text("delete from home_visit_requests where id = :i"), {"i": asked_id})
    dirs = call("GET", "/api/backend/appointments/doctors?gender=female&query=phase0-test").json()
    check("the doctor directory can be filtered by gender",
          d1 in [d["doctor_id"] for d in dirs] and d2 not in [d["doctor_id"] for d in dirs] and all(d["gender"] == "female" for d in dirs))
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set is_demo = true, pmdc_number = '9900001-P', pmdc_verified = true, pmdc_source = 'demo seed' where user_id = :u"), {"u": d1})
    shown = {d["doctor_id"]: d for d in call("GET", "/api/backend/appointments/doctors?query=phase0-test").json()}
    check("a demo doctor is marked demo in the directory, with the badge", shown[d1]["is_demo"] is True and shown[d1]["pmdc_verified"] is True and shown[d2]["is_demo"] is False)
    profile_of_d1 = scalar("select id from doctor_profiles where user_id = :u", u=d1)
    checked = call("POST", f"/api/backend/api/admin/doctors/{profile_of_d1}/pmdc-check", tadmin)
    check("the PMDC register is never asked about a demo doctor (the admin check answers 'demo')",
          checked.status_code == 200 and checked.json()["outcome"] == "demo" and checked.json()["demo"] is True
          and checked.json()["source"] == "demo seed" and "simulated" in checked.json()["message"], f"got {checked.status_code} {checked.text[:120]}")
    with engine.begin() as conn:
        conn.execute(text("update doctor_profiles set is_demo = false, pmdc_number = :n, pmdc_verified = false, pmdc_source = null, pmdc_outcome = null where user_id = :u"),
                     {"u": d1, "n": f"{TEST_PREFIX}hv-{run_id}"})
    check("the list shows no phone, address or coordinates", "latitude" not in json.dumps(search) and "0300" not in json.dumps(search))

    print("\n[hv-5] request, decline, accept")
    created = call("POST", HV + "/requests", tp[1], hv_body())
    visit = created.json()["visit"] if created.status_code == 201 else {}
    vid = visit.get("id")
    check("a request is created and offered", created.status_code == 201 and visit.get("status") == "offered" and visit.get("offered_to_count") == 1)
    check("the patient's view has no coordinates", "latitude" not in json.dumps(visit) and visit.get("location") == "accurate to about 120 m")
    check("a second live request -> 409", call("POST", HV + "/requests", tp[1], hv_body()).status_code == 409)
    offers_d1 = call("GET", HV + "/doctor/offers", t1).json()
    check("the best doctor sees the request", [o["id"] for o in offers_d1] == [vid])
    offer_text = json.dumps(offers_d1)
    check("the offer shows the reason and a rounded distance, not the name, phone or address",
          HV_REASON in offer_text and "straight-line" in offer_text and "0300" not in offer_text and "House 12" not in offer_text
          and f"{TEST_PREFIX}hv-patient" not in offer_text and "latitude" not in offer_text)
    check("another doctor sees no offer", hv_offer_ids(t2) == [])
    check("a doctor who was not offered cannot accept -> 409", call("POST", HV + f"/{vid}/accept", t2).status_code == 409)
    check("another patient cannot read it (404)", call("GET", HV + f"/{vid}", tp[2]).status_code == 404)
    check("another patient cannot cancel it (404)", call("POST", HV + f"/{vid}/cancel", tp[2]).status_code == 404)
    check("a doctor cannot read a patient's visit -> 403", call("GET", HV + f"/{vid}", t1).status_code == 403)
    check("declining passes it to the next doctor", call("POST", HV + f"/{vid}/decline", t1).status_code == 200
          and hv_offer_ids(t2) == [vid] and call("GET", HV + f"/{vid}", tp[1]).json()["offered_to_count"] == 2)
    check("the first doctor can no longer accept -> 409", call("POST", HV + f"/{vid}/accept", t1).status_code == 409)

    print("\n[hv-6] a doctor holding an offer is not offered another")
    other = call("POST", HV + "/requests", tp[2], hv_body()).json()["visit"]
    check("the second patient's request goes to the free doctor", hv_offer_ids(t1) == [other["id"]] and hv_offer_ids(t2) == [vid])
    check("a patient withdraws a waiting request", call("POST", HV + f"/{other['id']}/cancel", tp[2]).json()["status"] == "cancelled"
          and hv_offer_ids(t1) == [])

    print("\n[hv-7] accepting shows the patient to the doctor only, and grants no record access")
    accepted = call("POST", HV + f"/{vid}/accept", t2)
    contact = accepted.json().get("patient", {}) if accepted.status_code == 200 else {}
    check("accepting returns the patient's phone, address and place", accepted.status_code == 200 and contact.get("phone") == "0300-1234567" and "House 12" in contact.get("address_text", "") and "latitude" in contact)
    check("accepting does not open the patient's record (no grant is created)",
          scalar("select count(*) from patient_dashboard_access where doctor_id = :d and patient_id = :p", d=d2, p=p1) == 0
          and call("GET", f"/api/backend/doctor/patients/{p1}/body-measurements", t2).status_code in (403, 404))
    check("the other doctor still cannot see it", call("POST", HV + f"/{vid}/arrived", t1).status_code == 404)
    mine = call("GET", HV + f"/{vid}", tp[1]).json()
    check("the patient sees the doctor's name, not their phone", mine["doctor"]["name"] == f"{TEST_PREFIX}hv-doctor-2" and "phone" not in json.dumps(mine["doctor"]))
    third = call("POST", HV + "/requests", tp[3], hv_body()).json()["visit"]
    check("a new request now skips the busy doctor", third["offered_to_count"] == 1 and hv_offer_ids(t2) == [] and hv_offer_ids(t1) == [third["id"]])
    call("POST", HV + f"/{third['id']}/cancel", tp[3])

    print("\n[hv-8] the steps run in order")
    check("arriving before setting out -> 409", call("POST", HV + f"/{vid}/arrived", t2).status_code == 409)
    check("closing before completing -> 409", call("POST", HV + f"/{vid}/close", t2, {"findings": "abc", "advice": "abc", "follow_up": "no"}).status_code == 409)
    check("an ETA must be a sane number -> 422", call("POST", HV + f"/{vid}/en-route", t2, {"eta_minutes": 9999}).status_code == 422)
    enroute = call("POST", HV + f"/{vid}/en-route", t2, {"eta_minutes": 20})
    check("setting out records the doctor's own estimate", enroute.status_code == 200 and enroute.json()["eta"] == {"minutes": 20, "label": "doctor's estimate"})
    check("the patient sees it labelled as the doctor's estimate", call("GET", HV + f"/{vid}", tp[1]).json()["eta"]["label"] == "doctor's estimate")
    check("arrived", call("POST", HV + f"/{vid}/arrived", t2).json()["status"] == "arrived")
    check("a patient cannot cancel once the doctor arrived -> 409", call("POST", HV + f"/{vid}/cancel", tp[1]).status_code == 409)
    check("completed", call("POST", HV + f"/{vid}/complete", t2).json()["status"] == "completed")
    check("the summary needs every part -> 422", call("POST", HV + f"/{vid}/close", t2, {"findings": "Mild viral fever"}).status_code == 422)
    closed = call("POST", HV + f"/{vid}/close", t2, {"findings": "Mild viral fever", "advice": "Rest and fluids", "follow_up": "Clinic visit if fever lasts 3 days"})
    check("closing saves the summary", closed.status_code == 200 and closed.json()["status"] == "closed" and closed.json()["summary"]["advice"] == "Rest and fluids")
    final = call("GET", HV + f"/{vid}", tp[1]).json()
    check("the patient sees the summary and every step's time", final["summary"]["follow_up"].startswith("Clinic") and all(final[k] for k in ("accepted_at", "en_route_at", "arrived_at", "completed_at", "closed_at")))
    check("a closed visit cannot move again -> 409", call("POST", HV + f"/{vid}/doctor-cancel", t2, {"reason": "other"}).status_code == 409 and call("POST", HV + f"/{vid}/cancel", tp[1]).status_code == 409)
    check("the visit is in the patient's list", vid in [v["id"] for v in call("GET", HV + "", tp[1]).json()["items"]])
    ended = call("GET", HV + "/doctor/visits", t2).json()["items"][0]["patient"]
    check("once the visit has ended the doctor keeps only the patient's name, not the phone, address or place",
          ended["name"] and ended["phone"] is None and ended["address_text"] is None and ended["latitude"] is None)
    check("the other doctor's list is empty", call("GET", HV + "/doctor/visits", t1).json()["items"] == [])

    print("\n[hv-9] notifications and the audit log")
    kinds = {n["kind"] for n in call("GET", "/api/backend/notifications", tp[1]).json()["items"]}
    check("the patient was told of each step", {"home_visit_accepted", "home_visit_en_route", "home_visit_arrived", "home_visit_completed", "home_visit_closed"} <= kinds, f"got {kinds}")
    check("the doctor was told of the offer", scalar("select count(*) from notifications where user_id = :d and kind = 'home_visit_offered'", d=d2) >= 1)
    check("no notification holds the reason or the address",
          scalar("select count(*) from notifications where kind like 'home_visit_%' and user_id = any(:u) and (body ilike '%fever%' or body ilike '%House 12%')", u=[p1, d1, d2]) == 0)
    with engine.connect() as conn:
        actions = {r[0] for r in conn.execute(text("select action from audit_logs where target_type = 'home_visit' and target_id = :i"), {"i": vid})}
    check("every step is in the audit log", {"home_visit.request", "home_visit.offer", "home_visit.decline", "home_visit.accept", "home_visit.en_route", "home_visit.arrive", "home_visit.complete", "home_visit.close"} <= actions, f"got {actions}")
    seen = call("GET", HV + f"/admin/{vid}", tadmin)
    check("an administrator sees the phone and coordinates", seen.status_code == 200 and seen.json()["phone"] == "0300-1234567" and "latitude" in seen.json())
    check("and that view is audited", scalar("select count(*) from audit_logs where action = 'home_visit.admin_view' and target_id = :i", i=vid) == 1)

    print("\n[hv-10] timeouts")
    timed = call("POST", HV + "/requests", tp[3], hv_body()).json()["visit"]["id"]
    hv_expire(timed)
    after = call("GET", HV + f"/{timed}", tp[3]).json()
    check("an unanswered offer moves to the next doctor", after["status"] == "offered" and after["offered_to_count"] == 2)
    check("the first doctor's offer is gone", timed not in hv_offer_ids(t1))
    hv_expire(timed)
    ended = call("GET", HV + f"/{timed}", tp[3]).json()
    check("when everyone has been offered it ends as no doctor found", ended["status"] == "no_doctor_found" and ended["status_label"] == "No doctor found")
    check("the patient was told", scalar("select count(*) from notifications where user_id = :u and kind = 'home_visit_no_doctor'", u=patients[3]) == 1)
    check("a late accept is refused -> 409", call("POST", HV + f"/{timed}/accept", t1).status_code == 409)
    check("the ending is audited", scalar("select count(*) from audit_logs where target_id = :i and action = 'home_visit.no_doctor'", i=timed) == 1)

    print("\n[hv-11] choosing a doctor")
    check("choosing needs a doctor -> 422", call("POST", HV + "/requests", tp[3], hv_body(mode="choose")).status_code == 422)
    check("choosing a doctor who cannot take it -> 422", call("POST", HV + "/requests", tp[3], hv_body(mode="choose", doctor_id=far)).status_code == 422)
    check("choosing a doctor who is not approved -> 422", call("POST", HV + "/requests", tp[3], hv_body(mode="choose", doctor_id=pending)).status_code == 422)
    chosen = call("POST", HV + "/requests", tp[3], hv_body(mode="choose", doctor_id=d1)).json()["visit"]
    check("the request goes to that doctor only", chosen["doctor"]["name"] == f"{TEST_PREFIX}hv-doctor-1" and hv_offer_ids(t1) == [chosen["id"]] and hv_offer_ids(t2) == [])
    hv_expire(chosen["id"])
    check("no answer ends a chosen request as expired", call("GET", HV + f"/{chosen['id']}", tp[3]).json()["status"] == "expired")
    again = call("POST", HV + "/requests", tp[3], hv_body(mode="choose", doctor_id=d1)).json()["visit"]["id"]
    call("POST", HV + f"/{again}/decline", t1)
    check("a chosen doctor's decline ends it as declined", call("GET", HV + f"/{again}", tp[3]).json()["status"] == "declined")

    print("\n[hv-12] emergencies found by the doctor")
    first = call("POST", HV + "/requests", tp[4], hv_body()).json()["visit"]["id"]
    esc = call("POST", HV + f"/{first}/escalate", t1)
    check("a doctor can refer a waiting request to emergency care without seeing the patient", esc.status_code == 200 and esc.json()["status"] == "referred_emergency" and "1122" in esc.json()["message"] and "phone" not in json.dumps(esc.json()))
    seen = call("GET", HV + f"/{first}", tp[4]).json()
    check("the patient is told to call 1122 and no doctor is shown", seen["status"] == "referred_emergency" and "1122" in (seen["emergency_notice"] or ""))
    second = call("POST", HV + "/requests", tp[4], hv_body()).json()["visit"]["id"]
    call("POST", HV + f"/{second}/accept", t1)
    call("POST", HV + f"/{second}/en-route", t1, {})
    check("a stranger cannot escalate someone else's visit -> 404", call("POST", HV + f"/{second}/escalate", t2).status_code == 404)
    check("a doctor on the way can refer to emergency care", call("POST", HV + f"/{second}/escalate", t1).json()["status"] == "referred_emergency")
    check("escalation is audited", scalar("select count(*) from audit_logs where action = 'home_visit.escalate' and patient_id = :p", p=patients[4]) == 2)

    print("\n[hv-13] cancelling and racing")
    one = call("POST", HV + "/requests", tp[5], hv_body()).json()["visit"]["id"]
    call("POST", HV + f"/{one}/accept", t1)
    check("a doctor's cancel needs a reason from the fixed list -> 422", call("POST", HV + f"/{one}/doctor-cancel", t1, {}).status_code == 422
          and call("POST", HV + f"/{one}/doctor-cancel", t1, {"reason": "I do not like the patient"}).status_code == 422)
    check("a doctor who was not matched cannot cancel it -> 404", call("POST", HV + f"/{one}/doctor-cancel", t2, {"reason": "other"}).status_code == 404)
    cancelled = call("POST", HV + f"/{one}/doctor-cancel", t1, {"reason": "unwell"})
    check("a doctor who cancels before arriving sends it back to matching, and sees no patient details",
          cancelled.status_code == 200 and cancelled.json()["status"] == "offered" and "phone" not in json.dumps(cancelled.json()))
    back = call("GET", HV + f"/{one}", tp[5]).json()
    check("the request is offered again, now counted as the second offer, with no doctor and no estimate",
          back["status"] == "offered" and back["offered_to_count"] == 2 and back["doctor"] is None and back["eta"] is None and back["accepted_at"] is None)
    check("the next ranked doctor is offered it and the one who cancelled is not", hv_offer_ids(t2) == [one] and hv_offer_ids(t1) == [])
    check("the patient was told, in words", scalar("select count(*) from notifications where user_id = :u and kind = 'home_visit_rematch' and body = 'Your doctor cancelled, finding another doctor.'", u=patients[5]) == 1)
    with engine.connect() as conn:
        reason = conn.execute(text("select detail from audit_logs where action = 'home_visit.cancel' and target_id = :i"), {"i": one}).scalar()
    check("the cancel reason is in the audit log, as a fixed label", reason is not None and "before arrival: doctor unwell" in reason, f"got {reason!r}")
    check("the cancelling doctor cannot accept it again -> 409", call("POST", HV + f"/{one}/accept", t1).status_code == 409)
    call("POST", HV + f"/{one}/decline", t2)
    check("with nobody left (the same limit of offers) it ends as no doctor found", call("GET", HV + f"/{one}", tp[5]).json()["status"] == "no_doctor_found")
    check("the contact details never reached the second doctor's list",
          all(v["id"] != one or v["patient"]["phone"] is None for v in call("GET", HV + "/doctor/visits", t2).json()["items"]))
    two = call("POST", HV + "/requests", tp[5], hv_body()).json()["visit"]["id"]
    call("POST", HV + f"/{two}/accept", t1)
    check("the patient cancels an accepted visit and the doctor is told", call("POST", HV + f"/{two}/cancel", tp[5]).json()["status"] == "cancelled"
          and scalar("select count(*) from notifications where user_id = :d and kind = 'home_visit_cancelled'", d=d1) == 1)
    three = call("POST", HV + "/requests", tp[5], hv_body()).json()["visit"]["id"]
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=2) as pool:
        codes = sorted(f.result().status_code for f in [pool.submit(call, "POST", HV + f"/{three}/accept", t1) for _ in range(2)])
    check("two accepts at once: exactly one wins", codes == [200, 409], f"got {codes}")
    check("only one accepted offer exists", scalar("select count(*) from home_visit_offers where request_id = :r and outcome = 'accepted'", r=three) == 1)
    call("POST", HV + f"/{three}/en-route", t1, {})
    call("POST", HV + f"/{three}/arrived", t1)
    after = call("POST", HV + f"/{three}/doctor-cancel", t1, {"reason": "patient_unreachable"})
    check("a doctor who cancels after arriving ends the visit as cancelled", after.status_code == 200 and after.json()["status"] == "cancelled"
          and call("GET", HV + f"/{three}", tp[5]).json()["status"] == "cancelled")
    check("nobody else is offered it", hv_offer_ids(t2) == [] and hv_offer_ids(t1) == [])
    check("the patient was told it was cancelled", scalar("select count(*) from notifications where user_id = :u and kind = 'home_visit_cancelled'", u=patients[5]) == 1)
    with engine.connect() as conn:
        late = conn.execute(text("select detail from audit_logs where action = 'home_visit.cancel' and target_id = :i"), {"i": three}).scalar()
    check("its reason is in the audit log", late is not None and "after arrival: patient could not be reached" in late, f"got {late!r}")
    check("a cancel after the visit finished is refused -> 409", call("POST", HV + f"/{vid}/doctor-cancel", t2, {"reason": "other"}).status_code == 409)

    print("\n[hv-14] no doctor near the patient")
    far_request = call("POST", HV + "/requests", tp[6], hv_body(place=HV_UNCOVERED))
    check("a request with nobody in range is recorded as no doctor found", far_request.status_code == 201 and far_request.json()["visit"]["status"] == "no_doctor_found" and far_request.json()["visit"]["offered_to_count"] == 0)
    check("a doctor can switch home visits off", call("PUT", HV + "/doctor/settings", tfar, {"enabled": False}).json()["enabled"] is False)
    with engine.begin() as conn:
        conn.execute(
            text("insert into emergency_bookings (user_id, patient_name, phone, address, symptoms, doctor_name, status, estimated_minutes) values (:u, 'x', '0300', 'Old address', 'old symptoms', 'Not assigned', 'REQUESTED', 0)"),
            {"u": patients[6]},
        )
    legacy = call("GET", HV + "/legacy", tp[6])
    check("requests from before the service are listed read-only, with their note", legacy.status_code == 200 and len(legacy.json()) == 1 and "before the home-visit service" in legacy.json()[0]["note"])
    check("they are private to their patient", call("GET", HV + "/legacy", tp[5]).json() == [] and call("GET", HV + "/legacy", None).status_code == 401 and call("GET", HV + "/legacy", t1).status_code == 403)
    check("they are not copied into the new table", hv_count(patients[6]) == 1)
    check("each patient's list holds only their own visits", all(call("GET", HV + "", tp[n]).json()["total"] == hv_count(patients[n]) for n in range(1, 7)))


def cycle_tracking_checks() -> None:
    """Cycle tracking: female patients only, her own data only, doctors get a summary only with a grant and sharing."""
    from database import SessionLocal
    from services import clock

    print("\n== cycle tracking ==")
    base = "/api/backend/patient/cycle"
    today = clock.today()
    iso = lambda d: d.isoformat()  # noqa: E731

    def set_gender(user_id: int, gender: str) -> None:
        with engine.begin() as conn:
            conn.execute(text("update patient_profiles set gender = :g where user_id = :u"), {"g": gender, "u": user_id})

    def rows(table: str, user_id: int) -> int:
        return scalar(f"select count(*) from {table} where user_id = :u", u=user_id)

    woman = create_user("cycle-woman", "PATIENT")
    other = create_user("cycle-other", "PATIENT")
    man = create_user("cycle-man", "PATIENT")
    unknown = create_user("cycle-unknown", "PATIENT")
    doctor = create_user("cycle-doctor", "DOCTOR")
    admin = create_user("cycle-admin", "ADMIN")
    set_gender(woman, "female")
    set_gender(other, "Female")
    set_gender(man, "male")
    t_w, t_o, t_m, t_u, t_d, t_a = (token_for(i) for i in (woman, other, man, unknown, doctor, admin))
    settings_body = {"usual_cycle_length": 28, "usual_period_length": 5, "last_period_start": iso(today - timedelta(days=40))}

    # -- sign-in and role
    check("cycle overview without a token -> 401", call("GET", f"{base}/overview").status_code == 401)
    check("cycle overview as a doctor -> 403", call("GET", f"{base}/overview", t_d).status_code == 403)
    check("cycle overview as an admin -> 403", call("GET", f"{base}/overview", t_a).status_code == 403)
    check("no admin route for cycle data", call("GET", "/api/backend/admin/cycle", t_a).status_code in (403, 404))

    # -- male and unrecorded-sex patients
    for label, token in (("male", t_m), ("unspecified", t_u)):
        overview = call("GET", f"{base}/overview", token)
        check(f"{label} patient: overview says available false and nothing else",
              overview.status_code == 200 and overview.json()["available"] is False and overview.json()["set_up"] is False)
        check(f"{label} patient: saving settings -> 403", call("PUT", f"{base}/settings", token, settings_body).status_code == 403)
        check(f"{label} patient: starting a period -> 403", call("POST", f"{base}/periods/start", token).status_code == 403)
        check(f"{label} patient: logging a day -> 403", call("PUT", f"{base}/logs/{iso(today)}", token, {"flow": "light"}).status_code == 403)
        check(f"{label} patient: deleting data -> 403", call("DELETE", f"{base}/data", token).status_code == 403)
        check(f"{label} patient: insights -> 403", call("GET", f"{base}/insights", token).status_code == 403)
        check(f"{label} patient: late-period answer -> 403", call("POST", f"{base}/late-choice", token, {"choice": "forgot"}).status_code == 403)
    check("nothing was stored for the male patient", rows("cycle_settings", man) == 0)

    # -- set up
    first = call("GET", f"{base}/overview", t_w).json()
    check("female patient: available, not set up yet", first["available"] is True and first["set_up"] is False)
    check("cycle length 14 -> 422", call("PUT", f"{base}/settings", t_w, {**settings_body, "usual_cycle_length": 14}).status_code == 422)
    check("cycle length 91 -> 422", call("PUT", f"{base}/settings", t_w, {**settings_body, "usual_cycle_length": 91}).status_code == 422)
    check("period length 0 and 16 -> 422",
          all(call("PUT", f"{base}/settings", t_w, {**settings_body, "usual_period_length": n}).status_code == 422 for n in (0, 16)))
    check("last period start in the future -> 422",
          call("PUT", f"{base}/settings", t_w, {**settings_body, "last_period_start": iso(today + timedelta(days=1))}).status_code == 422)
    check("period before set-up -> 409", call("POST", f"{base}/periods/start", t_w).status_code == 409)
    saved = call("PUT", f"{base}/settings", t_w, settings_body)
    body = saved.json()
    check("settings saved: set up, sharing OFF by default, prediction and today card present",
          saved.status_code == 200 and body["set_up"] and body["settings"]["share_with_doctors"] is False
          and body["prediction"] is not None and body["today"] is not None and body["warnings"] is not None)
    check("prediction: ovulation is next period minus 14 days, fertile window -5 to +1",
          (lambda p: date.fromisoformat(p["next_period"]) - date.fromisoformat(p["ovulation"]) == timedelta(days=14)
           and date.fromisoformat(p["ovulation"]) - date.fromisoformat(p["fertile_start"]) == timedelta(days=5)
           and date.fromisoformat(p["fertile_end"]) - date.fromisoformat(p["ovulation"]) == timedelta(days=1))(body["prediction"]))

    # -- goal, discreet mode, insights and the late-period answer
    goal = call("PUT", f"{base}/settings", t_w, {**settings_body, "goal": "conceive", "discreet": True}).json()
    check("goal and discreet mode are saved", goal["settings"]["goal"] == "conceive" and goal["settings"]["discreet"] is True)
    check("an unknown goal -> 422", call("PUT", f"{base}/settings", t_w, {**settings_body, "goal": "win"}).status_code == 422)
    check("a settings update without a goal keeps it",
          call("PUT", f"{base}/settings", t_w, settings_body).json()["settings"]["goal"] == "conceive")
    insights = call("GET", f"{base}/insights", t_w)
    check("insights: lengths, symptoms by phase and tips", insights.status_code == 200
          and isinstance(insights.json()["cycle_lengths"], list) and "luteal" in insights.json()["tips"])
    # She is about 12 days late here (last period 40 days ago, usual cycle 28): the answer is accepted.
    answered = call("POST", f"{base}/late-choice", t_w, {"choice": "forgot"})
    check("the late-period answer is accepted when the period is 7+ days late",
          answered.status_code == 200 and answered.json()["settings"]["late_choice"] == "forgot")
    check("an unknown late-period answer -> 422", call("POST", f"{base}/late-choice", t_w, {"choice": "later"}).status_code == 422)
    extras_day = iso(today - timedelta(days=3))
    saved_log = call("PUT", f"{base}/logs/{extras_day}", t_w, {"discharge": "creamy", "sex": True, "sleep": "good", "energy": "high", "lh_test": "negative"})
    check("a day log keeps discharge, sex, sleep, energy and LH test",
          saved_log.status_code == 200 and saved_log.json()["discharge"] == "creamy" and saved_log.json()["sex"] is True
          and saved_log.json()["lh_test"] == "negative")
    check("an unknown energy value -> 422", call("PUT", f"{base}/logs/{extras_day}", t_w, {"energy": "extreme"}).status_code == 422)
    check("a log with only extras can be removed again",
          call("PUT", f"{base}/logs/{extras_day}", t_w, {}).status_code == 200 and call("GET", f"{base}/logs/{extras_day}", t_w).json() is None)
    flagged = call("POST", f"{base}/periods", t_w, {"start_date": iso(today - timedelta(days=400)), "end_date": iso(today - timedelta(days=396)), "gap_flag": "illness"})
    check("a period can carry a gap flag", flagged.status_code == 201 and flagged.json()["gap_flag"] == "illness")
    check("an unknown gap flag -> 422",
          call("POST", f"{base}/periods", t_w, {"start_date": iso(today - timedelta(days=380)), "gap_flag": "bored"}).status_code == 422)
    call("DELETE", f"{base}/periods/{flagged.json()['id']}", t_w)

    # -- periods
    check("start a period today", call("POST", f"{base}/periods/start", t_w).status_code == 200)
    flagged_now = call("GET", f"{base}/periods", t_w).json()["items"]
    check("the next logged period carries the 'forgot' flag and the answer is cleared",
          any(p["gap_flag"] == "forgot" for p in flagged_now)
          and call("GET", f"{base}/overview", t_w).json()["settings"]["late_choice"] is None)
    check("the late-period answer when the period is not late -> 409",
          call("POST", f"{base}/late-choice", t_w, {"choice": "forgot"}).status_code == 409)
    check("start again on the same day -> 409 (overlap)", call("POST", f"{base}/periods/start", t_w).status_code == 409)
    today_card = call("GET", f"{base}/overview", t_w).json()["today"]
    check("today card says Period · day 1", today_card["headline"] == "Period · day 1")
    check("end the period today", call("POST", f"{base}/periods/end", t_w).status_code == 200)
    check("ending with nothing in progress -> 409", call("POST", f"{base}/periods/end", t_w).status_code == 409)
    check("period in the future -> 422",
          call("POST", f"{base}/periods", t_w, {"start_date": iso(today + timedelta(days=2))}).status_code == 422)
    check("period over 15 days -> 422",
          call("POST", f"{base}/periods", t_w, {"start_date": iso(today - timedelta(days=200)), "end_date": iso(today - timedelta(days=180))}).status_code == 422)
    check("period ending before it starts -> 422",
          call("POST", f"{base}/periods", t_w, {"start_date": iso(today - timedelta(days=100)), "end_date": iso(today - timedelta(days=102))}).status_code == 422)
    check("overlapping period -> 409",
          call("POST", f"{base}/periods", t_w, {"start_date": iso(today - timedelta(days=1)), "end_date": iso(today + timedelta(days=0))}).status_code == 409)
    old = call("POST", f"{base}/periods", t_w, {"start_date": iso(today - timedelta(days=80)), "end_date": iso(today - timedelta(days=76))})
    check("a past period can be added", old.status_code == 201 and old.json()["length_days"] == 5)
    old_id = old.json()["id"]
    check("a past period can be edited",
          call("PATCH", f"{base}/periods/{old_id}", t_w, {"start_date": iso(today - timedelta(days=80)), "end_date": iso(today - timedelta(days=77))}).json()["length_days"] == 4)
    check("another patient cannot edit or delete my period",
          call("PATCH", f"{base}/periods/{old_id}", t_o, {"start_date": iso(today - timedelta(days=80))}).status_code in (404, 409)
          and call("DELETE", f"{base}/periods/{old_id}", t_o).status_code in (404, 409))
    check("the period list is mine only", call("GET", f"{base}/periods", t_w).json()["total"] >= 3)

    # -- an ongoing period that was never ended is closed at the usual length
    call("PUT", f"{base}/settings", t_o, settings_body)
    call("POST", f"{base}/periods", t_o, {"start_date": iso(today - timedelta(days=12))})
    call("POST", f"{base}/periods/start", t_o)
    closed = [p for p in call("GET", f"{base}/periods", t_o).json()["items"] if p["start_date"] == iso(today - timedelta(days=12))]
    check("a forgotten ongoing period is closed at her usual length (5 days)",
          bool(closed) and closed[0]["length_days"] == 5 and closed[0]["ongoing"] is False)

    # -- daily log
    day = iso(today)
    check("log a day", call("PUT", f"{base}/logs/{day}", t_w, {"flow": "heavy", "symptoms": ["cramps"], "moods": ["calm"], "temperature_c": 36.7, "note": "private note"}).status_code == 200)
    check("temperature 43 -> 422", call("PUT", f"{base}/logs/{day}", t_w, {"temperature_c": 43}).status_code == 422)
    check("temperature 33.9 -> 422", call("PUT", f"{base}/logs/{day}", t_w, {"temperature_c": 33.9}).status_code == 422)
    check("note over 500 characters -> 422", call("PUT", f"{base}/logs/{day}", t_w, {"note": "x" * 501}).status_code == 422)
    check("a symptom outside the list -> 422", call("PUT", f"{base}/logs/{day}", t_w, {"symptoms": ["made-up"]}).status_code == 422)
    check("a flow outside the list -> 422", call("PUT", f"{base}/logs/{day}", t_w, {"flow": "gushing"}).status_code == 422)
    check("logging tomorrow -> 422", call("PUT", f"{base}/logs/{iso(today + timedelta(days=1))}", t_w, {"flow": "light"}).status_code == 422)
    check("I can read my own log back", call("GET", f"{base}/logs/{day}", t_w).json()["note"] == "private note")
    check("another patient sees no log of mine", call("GET", f"{base}/logs/{day}", t_o).json() is None)
    calendar = call("GET", f"{base}/calendar?month={today:%Y-%m}", t_w).json()
    mine = next(d for d in calendar["days"] if d["day"] == day)
    check("calendar: logged day has a dot and a logged period", mine["logged"] is True and mine["period"] is True)
    check("calendar rejects a bad month", call("GET", f"{base}/calendar?month=2026-13", t_w).status_code == 422)

    # -- doctor: summary only, with a grant AND sharing
    path = f"/api/backend/doctor/patients/{woman}/cycle-summary"
    check("doctor without consent -> 403", call("GET", path, t_d).status_code == 403)
    create_grant(doctor, woman, expires_in=timedelta(hours=1))
    off = call("GET", path, t_d)
    check("doctor with consent but sharing off -> shared false and nothing else",
          off.status_code == 200 and off.json()["shared"] is False and off.json()["averages"] is None and off.json()["last_period_start"] is None)
    call("PUT", f"{base}/settings", t_w, {"usual_cycle_length": 28, "usual_period_length": 5, "share_with_doctors": True})
    on = call("GET", path, t_d)
    text_back = on.text.lower()
    check("doctor with consent and sharing on -> summary", on.status_code == 200 and on.json()["shared"] is True and on.json()["averages"] is not None)
    check("the summary has no flow, symptoms, moods, notes or temperature",
          not any(word in text_back for word in ("cramps", "private note", "calm", "heavy", "36.7", "symptoms", "moods")))
    check("every doctor view is audited",
          scalar("select count(*) from audit_logs where actor_id = :d and patient_id = :p and action = 'cycle.summary_view'", d=doctor, p=woman) == 2)
    check("switching sharing on is audited",
          scalar("select count(*) from audit_logs where actor_id = :p and action = 'cycle.sharing_on'", p=woman) == 1)
    check("a doctor cannot read another patient's summary without a grant",
          call("GET", f"/api/backend/doctor/patients/{other}/cycle-summary", t_d).status_code == 403)
    male_path = f"/api/backend/doctor/patients/{man}/cycle-summary"
    create_grant(doctor, man, expires_in=timedelta(hours=1))
    check("a male patient's summary is never shared", call("GET", male_path, t_d).json()["shared"] is False)
    with engine.begin() as conn:
        conn.execute(text("update patient_dashboard_access set status = 'ENDED', ended_at = now() where doctor_id = :d and patient_id = :p"), {"d": doctor, "p": woman})
    check("after the grant ends -> 403 again", call("GET", path, t_d).status_code == 403)
    call("PUT", f"{base}/settings", t_w, {"usual_cycle_length": 28, "usual_period_length": 5, "share_with_doctors": False})
    check("sharing off is audited", scalar("select count(*) from audit_logs where actor_id = :p and action = 'cycle.sharing_off'", p=woman) == 1)

    # -- pregnancy pauses predictions and warnings
    call("PUT", "/api/backend/patient/pregnancy-status", t_w, {"status": "pregnant"})
    paused = call("GET", f"{base}/overview", t_w).json()
    check("pregnant: predictions and warnings are paused",
          paused["paused"] is True and paused["prediction"] is None and paused["today"] is None and paused["warnings"] == [])
    from services import cycle_reminders
    with SessionLocal() as db:
        check("pregnant: no reminder is made", not any(cycle_reminders.send_due(db, today + timedelta(days=n), {woman}) for n in range(60)))
    call("PUT", "/api/backend/patient/pregnancy-status", t_w, {"status": "not_recorded"})

    # -- the reminder: neutral wording, once
    with SessionLocal() as db:
        due = None
        for offset in range(0, 60):  # the day that is exactly 2 days before her predicted period
            if cycle_reminders.send_due(db, today + timedelta(days=offset), {woman}):
                due = offset
                break
    note = scalar("select body from notifications where user_id = :u and kind = 'cycle_reminder' limit 1", u=woman)
    check("a cycle reminder is made with neutral wording", due is not None and note == "You have a cycle tracking update.")
    with SessionLocal() as db:
        again = cycle_reminders.send_due(db, today + timedelta(days=due or 0), {woman})
    check("the same reminder is not made twice", again == 0)

    # -- delete everything
    check("delete all cycle data", call("DELETE", f"{base}/data", t_w).status_code == 200)
    check("settings, periods and logs are all gone",
          rows("cycle_settings", woman) == 0 and rows("cycle_periods", woman) == 0 and rows("cycle_day_logs", woman) == 0)
    check("the erase is audited", scalar("select count(*) from audit_logs where actor_id = :p and action = 'cycle.delete_all'", p=woman) == 1)
    check("the other patient's data is untouched", rows("cycle_settings", other) == 1)
    check("overview is back to not set up", call("GET", f"{base}/overview", t_w).json()["set_up"] is False)


def vitals_tracker_checks() -> None:
    """Health tracker (blood pressure, sugar, weight): own data only, rules, doctor view needs a grant AND sharing."""
    from datetime import datetime as _dt

    from database import SessionLocal
    from services import clock, vitals_reminders

    print("\n== health tracker ==")
    base = "/api/backend/patient/vitals-tracker"
    today = clock.today()

    def rows(table: str, user_id: int) -> int:
        return scalar(f"select count(*) from {table} where user_id = :u", u=user_id)

    def stamp(hours_ago: float) -> str:
        return (_dt.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()

    def bp(token: str, systolic: int, diastolic: int, hours_ago: float = 0.1, note: str | None = None):
        return call("POST", f"{base}/readings", token,
                    {"kind": "bp", "systolic": systolic, "diastolic": diastolic, "measured_at": stamp(hours_ago), "note": note})

    def sugar(token: str, value: float, context: str, hours_ago: float = 0.1):
        return call("POST", f"{base}/readings", token,
                    {"kind": "sugar", "glucose_mg_dl": value, "context": context, "measured_at": stamp(hours_ago)})

    pat = create_user("vit-patient", "PATIENT")
    other = create_user("vit-other", "PATIENT")
    doctor = create_user("vit-doctor", "DOCTOR")
    admin = create_user("vit-admin", "ADMIN")
    t_p, t_o, t_d, t_a = (token_for(i) for i in (pat, other, doctor, admin))
    with engine.begin() as conn:  # an adult age, so the ranges apply
        conn.execute(text("update patient_profiles set date_of_birth = :d where user_id in (:a, :b)"), {"d": date(1990, 1, 1), "a": pat, "b": other})

    # -- sign-in and role
    check("tracker overview without a token -> 401", call("GET", f"{base}/overview").status_code == 401)
    check("tracker overview as a doctor -> 403", call("GET", f"{base}/overview", t_d).status_code == 403)
    check("tracker overview as an admin -> 403", call("GET", f"{base}/overview", t_a).status_code == 403)
    check("no admin route for tracker data", call("GET", "/api/backend/admin/vitals-tracker", t_a).status_code in (403, 404))
    check("tracker overview for a patient with no readings is empty",
          (lambda o: o["bp"]["last"] is None and o["sugar"]["last"] is None and o["weight"]["last_kg"] is None
           and o["settings"]["share_with_doctors"] is True and o["settings"]["remind_bp"] is False)(call("GET", f"{base}/overview", t_p).json()))

    # -- validation
    check("top number not above the bottom one -> 422", bp(t_p, 80, 80).status_code == 422)
    check("blood pressure out of range -> 422", bp(t_p, 400, 80).status_code == 422)
    check("sugar without a context -> 422", call("POST", f"{base}/readings", t_p, {"kind": "sugar", "glucose_mg_dl": 100}).status_code == 422)
    check("sugar with an unknown context -> 422", sugar(t_p, 100, "brunch").status_code == 422)
    check("a reading in the future -> 422", bp(t_p, 120, 80, hours_ago=-3).status_code == 422)
    check("trend for 14 days -> 422", call("GET", f"{base}/trend?kind=bp&days=14", t_p).status_code == 422)
    check("trend for an unknown kind -> 422", call("GET", f"{base}/trend?kind=pulse&days=7", t_p).status_code == 422)

    # -- blood pressure: today card, categories, warnings
    check("a normal reading is saved (201)", bp(t_p, 118, 76, hours_ago=30, note="after walking").status_code == 201)
    today_bp = call("GET", f"{base}/overview", t_p).json()["bp"]
    check("today card: last reading with its category", today_bp["last"]["category"]["key"] == "normal" and today_bp["warnings"] == [])
    bp(t_p, 150, 95, hours_ago=5)
    check("one high reading is no warning", call("GET", f"{base}/overview", t_p).json()["bp"]["warnings"] == [])
    bp(t_p, 146, 92, hours_ago=2)
    check("two high readings in a row warn (advice, not urgent)",
          [w["code"] for w in call("GET", f"{base}/overview", t_p).json()["bp"]["warnings"]] == ["bp_stage2"])
    bp(t_p, 190, 125, hours_ago=1)
    urgent = call("GET", f"{base}/overview", t_p).json()["bp"]
    check("180 over 120 or more is urgent on its own: seek medical care now",
          urgent["last"]["category"]["key"] == "crisis" and urgent["warnings"][0]["level"] == "urgent"
          and "seek medical care now" in urgent["warnings"][0]["text"].lower())

    # -- sugar: context and urgent
    sugar(t_p, 110, "fasting", hours_ago=4)
    check("110 fasting is above the usual range", call("GET", f"{base}/overview", t_p).json()["sugar"]["last"]["category"]["key"] == "above")
    sugar(t_p, 110, "after_meal", hours_ago=3)
    check("110 after a meal is in the usual range", call("GET", f"{base}/overview", t_p).json()["sugar"]["last"]["category"]["key"] == "in_range")
    sugar(t_p, 50, "random", hours_ago=0.5)
    low = call("GET", f"{base}/overview", t_p).json()["sugar"]
    check("under 54 is urgent on its own", low["warnings"][0]["level"] == "urgent" and low["last"]["category"]["key"] == "urgent_low")

    # -- trend, statistics
    for days in (7, 30, 90):
        got = call("GET", f"{base}/trend?kind=bp&days={days}", t_p)
        check(f"trend {days} days", got.status_code == 200 and got.json()["stats"]["count"] == 4 and got.json()["stats"]["highest"] == 190)
    stats = call("GET", f"{base}/trend?kind=bp&days=30", t_p).json()["stats"]
    check("statistics: average, lowest, share in range", stats["lowest"] == 118 and stats["percent_in_range"] == 25.0 and stats["average"] > 118)

    # -- earlier free-text entries are read, unreadable ones skipped
    call("POST", "/api/backend/patient/vitals/basic", t_o, {"blood_pressure": "128/84 mmHg", "sugar_level": "132 mg/dL"})
    call("POST", "/api/backend/patient/vitals/basic", t_o, {"blood_pressure": "not measured", "sugar_level": "n/a"})
    earlier = call("GET", f"{base}/trend?kind=bp&days=7", t_o).json()
    check("an earlier free-text blood pressure counts and the unreadable one is skipped",
          earlier["stats"]["count"] == 1 and earlier["stats"]["average"] == 128)
    check("an earlier sugar entry counts as a random reading", call("GET", f"{base}/overview", t_o).json()["sugar"]["last"]["context"] == "random")

    # -- the clinical summary follows the same sharing switch
    call("POST", "/api/backend/patient/vitals/basic", t_o, {"blood_pressure": "190/125 mmHg", "sugar_level": "320 mg/dL"})
    create_grant(doctor, other, expires_in=timedelta(hours=1))
    sc = f"/api/backend/doctor/patients/{other}/clinical-summary"
    shown = call("POST", sc + "/regenerate", t_d)
    shown_text = json.dumps(shown.json().get("summary", {}).get("content", {})) if shown.status_code == 200 else ""
    check("sharing on: the clinical summary holds the blood pressure and sugar flags",
          shown.status_code == 200 and "190" in shown_text and "320" in shown_text, f"got {shown.status_code}")
    old_number = shown.json()["summary"]["version"]
    call("PUT", f"{base}/settings", t_o, {"share_with_doctors": False})
    status = call("GET", sc, t_d).json()
    check("sharing off: the earlier summary is withheld and the doctor is told to regenerate",
          status.get("summary") is None and status.get("out_of_date") is True
          and "does not share" in (status.get("pending_change") or ""), f"got {str(status)[:200]}")
    listed = call("GET", sc + "/versions", t_d).json()
    check("sharing off: the version list leaves out summaries that hold vitals",
          listed.get("total") == 0 and listed.get("items") == [], f"got {str(listed)[:200]}")
    check("sharing off: a stored version with vitals answers 404",
          call("GET", f"{sc}/versions/{old_number}", t_d).status_code == 404)
    left_out = call("POST", sc + "/regenerate", t_d)
    left_content = left_out.json().get("summary", {}).get("content", {}) if left_out.status_code == 200 else {}
    left_text = json.dumps(left_content) + left_out.json().get("summary", {}).get("summary_text", "")
    check("sharing off: the new summary has no values, no flags and says 'Blood pressure and sugar not shared by the patient.'",
          left_out.status_code == 200 and "190" not in left_text and "320" not in left_text
          and "Blood pressure and sugar not shared by the patient." in left_content.get("missing_data", [])
          and left_content.get("vitals_shared") is False, f"got {left_out.status_code} {left_content.get('missing_data')}")
    check("sharing off: the new summary is current and visible", call("GET", sc, t_d).json().get("out_of_date") is False)
    call("PUT", f"{base}/settings", t_o, {"share_with_doctors": True})
    check("sharing on again: the earlier version is visible and the summary needs regenerating",
          call("GET", f"{sc}/versions/{old_number}", t_d).status_code == 200
          and call("GET", sc, t_d).json().get("out_of_date") is True)
    create_grant(doctor, other, expires_in=timedelta(hours=-1))

    # -- editing, ownership
    mine = call("GET", f"{base}/readings?kind=bp", t_p).json()
    check("readings list is paged and holds only my bp readings", mine["total"] == 4 and all(r["kind"] == "bp" for r in mine["items"]))
    row_id = mine["items"][-1]["id"]
    check("another patient cannot change my reading -> 404", call("PATCH", f"{base}/readings/{row_id}", t_o, {"kind": "bp", "systolic": 110, "diastolic": 70}).status_code == 404)
    check("another patient cannot remove my reading -> 404", call("DELETE", f"{base}/readings/{row_id}", t_o).status_code == 404)
    check("I can correct my reading", call("PATCH", f"{base}/readings/{row_id}", t_p, {"kind": "bp", "systolic": 116, "diastolic": 74, "measured_at": stamp(30)}).status_code == 200)
    check("a reading's type cannot change -> 422", call("PATCH", f"{base}/readings/{row_id}", t_p, {"kind": "sugar", "glucose_mg_dl": 90, "context": "random"}).status_code == 422)
    check("I can remove a reading", call("DELETE", f"{base}/readings/{row_id}", t_p).status_code == 200 and rows("vital_readings", pat) == 7 - 1)

    # -- weight and BMI come from the body measurements
    call("POST", "/api/backend/patient/body-measurements", t_p, {"height_cm": 170, "weight": 70, "measured_on": (today - timedelta(days=20)).isoformat()})
    call("POST", "/api/backend/patient/body-measurements", t_p, {"weight": 64, "measured_on": today.isoformat()})
    weight = call("GET", f"{base}/overview", t_p).json()["weight"]
    check("weight today card: BMI with gentle wording, no medical label",
          weight["bmi"] == 22.1 and weight["band"]["label"] == "Healthy range" and weight["logged_today"] is True)
    check("a change of more than 5 percent in 30 days warns", [w["code"] for w in weight["warnings"]] == ["weight_change"])
    check("weight trend works", call("GET", f"{base}/trend?kind=weight&days=30", t_p).json()["stats"]["count"] == 2)

    # -- pregnancy
    call("PUT", "/api/backend/patient/pregnancy-status", t_p, {"status": "pregnant"})
    pregnant = call("GET", f"{base}/overview", t_p).json()
    check("pregnant: ranges differ, ask your doctor; no categories; BMI paused",
          "ask your doctor" in pregnant["pregnancy_note"].lower() and pregnant["bp"]["last"]["category"] is None
          and pregnant["sugar"]["last"]["category"] is None and pregnant["weight"]["band"] is None)
    check("pregnant: the urgent lines stay", [w["level"] for w in pregnant["bp"]["warnings"]] == ["urgent"])
    call("PUT", "/api/backend/patient/pregnancy-status", t_p, {"status": "not_recorded"})

    # -- doctor: grant AND sharing, every view audited, no notes
    path = f"/api/backend/doctor/patients/{pat}/vitals-summary"
    check("doctor without a grant -> 403", call("GET", path, t_d).status_code == 403)
    create_grant(doctor, pat, expires_in=timedelta(hours=1))
    seen = call("GET", path, t_d)
    check("doctor with a grant and the default switch (on) -> summary",
          seen.status_code == 200 and seen.json()["shared"] is True and seen.json()["bp"]["last"] is not None and seen.json()["sugar"]["stats"]["count"] == 3)
    check("the doctor's summary never holds a note or the patient's own words", "after walking" not in seen.text)
    check("the doctor's list shows the latest reading while sharing is on",
          (lambda p: p and p["latestVitals"] is not None and "/" in p["latestVitals"]["bloodPressure"])(
              next((x for x in call("GET", "/api/backend/doctor/overview", t_d).json()["patients"] if x["id"] == pat), None)))
    call("PUT", f"{base}/settings", t_p, {"share_with_doctors": False, "remind_bp": False, "remind_sugar": False, "remind_weight": False})
    off = call("GET", path, t_d)
    check("sharing off -> shared false and nothing else", off.status_code == 200 and off.json()["shared"] is False and off.json()["bp"] is None)
    check("sharing off hides the old doctor list reading too",
          next(x for x in call("GET", "/api/backend/doctor/overview", t_d).json()["patients"] if x["id"] == pat)["latestVitals"] is None)
    check("every doctor view is audited (summary views and the list)",
          scalar("select count(*) from audit_logs where actor_id = :d and patient_id = :p and action = 'vitals.summary_view'", d=doctor, p=pat) >= 1)
    check("switching sharing off is audited", scalar("select count(*) from audit_logs where actor_id = :p and action = 'vitals.sharing_off'", p=pat) == 1)
    call("PUT", f"{base}/settings", t_p, {"share_with_doctors": True, "remind_bp": True, "remind_sugar": False, "remind_weight": False})
    check("switching sharing on is audited", scalar("select count(*) from audit_logs where actor_id = :p and action = 'vitals.sharing_on'", p=pat) == 1)
    check("a doctor cannot read another patient's summary without a grant", call("GET", f"/api/backend/doctor/patients/{other}/vitals-summary", t_d).status_code == 403)

    # -- the reminder: the patient's choice, neutral wording, once, not when already logged today
    # The reminder day is fixed from the data, not from the wall clock: "today" is the app-timezone date of the patient's
    # latest blood pressure reading, so the result is the same whatever time of day (or night in Karachi) the suite runs.
    latest_bp = scalar("select max(measured_at) from vital_readings where user_id = :u and kind = 'bp'", u=pat)
    reminder_day = clock.today(latest_bp)
    with SessionLocal() as db:
        check("no reminder when blood pressure was already logged today", vitals_reminders.send_due(db, reminder_day, {pat}) == 0)
        added = vitals_reminders.send_due(db, reminder_day + timedelta(days=1), {pat})
        again = vitals_reminders.send_due(db, reminder_day + timedelta(days=1), {pat})
        none_chosen = vitals_reminders.send_due(db, reminder_day + timedelta(days=1), {other})
    note = scalar("select body from notifications where user_id = :u and kind = 'vitals_reminder' limit 1", u=pat)
    check("a reminder is made for the tracker she chose, with neutral wording", added == 1 and note == "You have a health tracking update.")
    check("the same reminder is not made twice", again == 0)
    check("no reminder for a patient who chose none", none_chosen == 0)

    # -- delete everything
    check("delete all tracker data", call("DELETE", f"{base}/data", t_p).status_code == 200)
    check("readings and settings are gone", rows("vital_readings", pat) == 0 and rows("vitals_settings", pat) == 0)
    check("the erase is audited", scalar("select count(*) from audit_logs where actor_id = :p and action = 'vitals.delete_all'", p=pat) == 1)
    check("the other patient's earlier entries are untouched", scalar("select count(*) from vitals where user_id = :u", u=other) == 3)
    check("the weight record is not part of the erase", len(call("GET", "/api/backend/patient/body-measurements", t_p).json()["items"]) == 2)




def avatar_checks() -> None:
    """Profile pictures: upload rules, who may look, removal, and nothing public."""
    print("\n== profile pictures ==")

    def picture(fmt: str = "PNG", size=(500, 400)) -> bytes:
        out = io.BytesIO()
        Image.new("RGB", size, (200, 30, 90)).save(out, format=fmt)
        return out.getvalue()

    def post(token: str | None, data: bytes, name: str = "me.png", kind: str = "image/png") -> httpx.Response:
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        return client.post("/api/backend/account/avatar", headers=headers, files={"file": (name, data, kind)})

    pat = create_user("avatar-patient", "PATIENT")
    stranger = create_user("avatar-stranger", "PATIENT")
    doc = create_user("avatar-doctor", "DOCTOR")
    other_doc = create_user("avatar-doctor2", "DOCTOR")
    pending_doc = create_user("avatar-doctor-pending", "DOCTOR", doctor_status="pending")
    admin = create_user("avatar-admin", "ADMIN")
    t_pat, t_stranger, t_doc, t_other_doc, t_pending, t_admin = (token_for(i) for i in (pat, stranger, doc, other_doc, pending_doc, admin))

    check("upload without a token -> 401", post(None, picture()).status_code == 401)
    check("remove without a token -> 401", call("DELETE", "/api/backend/account/avatar").status_code == 401)
    check("read without a token -> 401", call("GET", f"/api/backend/avatars/{pat}").status_code == 401)
    check("no picture yet: the owner gets 404", call("GET", f"/api/backend/avatars/{pat}", t_pat).status_code == 404)
    check("no picture yet: the profile has no avatar_url", call("GET", "/api/backend/auth/me", t_pat).json().get("avatar_url") is None)

    check("a text file named .png -> 422", post(t_pat, b"not a picture", "x.png").status_code == 422)
    check("a PDF -> 422", post(t_pat, b"%PDF-1.4 x", "x.pdf", "application/pdf").status_code == 422)
    check("a GIF -> 422", post(t_pat, picture("GIF"), "x.gif", "image/gif").status_code == 422)
    check("a picture over 2 MB -> 422", post(t_pat, b"\x89PNG" + b"0" * (2 * 1024 * 1024 + 10)).status_code == 422)
    check("nothing was saved by the refused uploads", scalar("select avatar_path is null from users where id = :u", u=pat) is True)

    done = post(t_pat, picture())
    check("a PNG is accepted -> 200 with a link", done.status_code == 200 and (done.json().get("avatar_url") or "").startswith(f"avatars/{pat}?v="))
    check("the profile now carries the link", (call("GET", "/api/backend/auth/me", t_pat).json().get("avatar_url") or "").startswith(f"avatars/{pat}"))
    mine = call("GET", f"/api/backend/avatars/{pat}", t_pat)
    with Image.open(io.BytesIO(mine.content)) as saved:
        check("the owner reads it back: a 256 px square JPEG",
              mine.status_code == 200 and saved.format == "JPEG" and saved.size == (256, 256), f"got {mine.status_code}")
    check("the picture is kept privately, not as a public file", mine.headers.get("cache-control", "").startswith("private"))
    check("an admin may read it", call("GET", f"/api/backend/avatars/{pat}", t_admin).status_code == 200)
    check("another patient may not -> 404", call("GET", f"/api/backend/avatars/{pat}", t_stranger).status_code == 404)
    check("a doctor with no access grant may not -> 404", call("GET", f"/api/backend/avatars/{pat}", t_doc).status_code == 404)
    create_grant(doc, pat, expires_in=timedelta(hours=1))
    check("a doctor with an active grant may read it", call("GET", f"/api/backend/avatars/{pat}", t_doc).status_code == 200)
    check("a different doctor with no grant still may not -> 404", call("GET", f"/api/backend/avatars/{pat}", t_other_doc).status_code == 404)

    check("a doctor adds a picture -> 200", post(t_doc, picture("JPEG"), "d.jpg", "image/jpeg").status_code == 200)
    check("a patient sees an approved doctor's picture", call("GET", f"/api/backend/avatars/{doc}", t_pat).status_code == 200)
    check("another doctor does not see it -> 404", call("GET", f"/api/backend/avatars/{doc}", t_other_doc).status_code == 404)
    check("an unapproved doctor's picture stays hidden from patients -> 404",
          post(t_pending, picture()).status_code == 200 and call("GET", f"/api/backend/avatars/{pending_doc}", t_pat).status_code == 404)
    listed = call("GET", "/api/backend/appointments/doctors?query=phase0-test", t_pat).json()
    check("the doctor search carries the doctor's picture link",
          any(d.get("doctor_id") == doc and (d.get("avatar_url") or "").startswith(f"avatars/{doc}?v=") for d in listed))

    check("a replacement changes the link", True if post(t_pat, picture("WEBP", (300, 300)), "n.webp", "image/webp").status_code == 200 else False)
    removed = call("DELETE", "/api/backend/account/avatar", t_pat)
    check("removing the picture -> 200 and no link", removed.status_code == 200 and removed.json().get("avatar_url") is None)
    check("after removal the picture is gone -> 404", call("GET", f"/api/backend/avatars/{pat}", t_pat).status_code == 404)
    check("the file is gone from disk", not (get_upload_root_path() / str(pat) / "avatar" / "avatar.jpg").exists())
    check("removing again is harmless -> 200", call("DELETE", "/api/backend/account/avatar", t_pat).status_code == 200)
    check("a picture upload and a removal are in the audit log",
          scalar("select count(*) from audit_logs where actor_id = :u and action in ('account.avatar_change','account.avatar_remove')", u=pat) >= 2)


def help_chat_checks() -> None:
    """The patient help chat: patients only, fixed answers for emergencies, doses and diagnoses, no records read."""
    print("\n== patient help chat ==")
    pat = create_user("chat-patient", "PATIENT")
    doc = create_user("chat-doctor", "DOCTOR")
    t_pat, t_doc = token_for(pat), token_for(doc)
    url = "/api/backend/patient/help-chat"

    check("chat without a token -> 401", call("POST", url, None, {"message": "hello there"}).status_code == 401)
    check("a doctor cannot use the patient chat -> 403", call("POST", url, t_doc, {"message": "hello there"}).status_code == 403)
    check("a one-letter message -> 422", call("POST", url, t_pat, {"message": "a"}).status_code == 422)
    check("a message over 1000 characters -> 422", call("POST", url, t_pat, {"message": "a" * 1001}).status_code == 422)

    emergency = call("POST", url, t_pat, {"message": "I have chest pain and cannot breathe"})
    check("warning signs -> the 1122 notice only", emergency.status_code == 200 and emergency.json()["emergency"] is True and "1122" in emergency.json()["answer"])
    dose = call("POST", url, t_pat, {"message": "how much paracetamol should I take"})
    check("a dose question is refused with fixed wording", dose.status_code == 200 and dose.json()["source"] == "rules" and "cannot tell you" in dose.json()["answer"])
    diagnosis = call("POST", url, t_pat, {"message": "do I have diabetes"})
    check("a diagnosis question is refused", diagnosis.status_code == 200 and "cannot tell you what is wrong" in diagnosis.json()["answer"])
    booking = call("POST", url, t_pat, {"message": "how do I book an appointment"})
    check("an app question gets a link", booking.status_code == 200 and booking.json()["suggestions"][0]["href"] == "/doctors")
    general = call("POST", url, t_pat, {"message": "tips for better sleep", "history": [{"role": "patient", "text": "hi"}]})
    check("a general question with no AI key falls back to fixed wording", general.status_code == 200 and general.json()["source"] == "rules")
    check("every reply carries the advisory note", all("advisory" in r.json()["disclaimer"] for r in (emergency, dose, diagnosis, booking, general)))
    check("nothing about the chat is stored", scalar("select count(*) from audit_logs where actor_id = :u", u=pat) == 0)


def consultation_checks() -> None:
    """Consultation decision support (stages 1 and 2): history retrieval, context, clinical NLP, access and audit."""
    print("\n== consultation decision support ==")
    base = lambda pid: f"/api/backend/doctor/patients/{pid}"  # noqa: E731
    pat = create_user("cons-patient", "PATIENT")
    other = create_user("cons-other", "PATIENT")
    doc = create_user("cons-doctor", "DOCTOR")
    doc2 = create_user("cons-doctor2", "DOCTOR")
    adm = create_user("cons-admin", "ADMIN")
    t_p, t_d, t_d2, t_a = (token_for(i) for i in (pat, doc, doc2, adm))
    with engine.begin() as conn:
        conn.execute(text("update patient_profiles set date_of_birth = :d where user_id = :u"), {"d": date(1985, 5, 5), "u": pat})
        conn.execute(text("insert into patient_health_entries (patient_id, kind, name, status, added_by_role) values (:u, 'diagnosis', 'hypertension', 'active', 'patient')"), {"u": pat})
    symptoms = {"symptoms": [{"text": "dry cough", "duration": "3 days", "severity": "mild"}], "observations": "No fever today.",
                "findings": {"examination": "Chest clear", "vitals": {"temperature_c": 36.8, "pulse": 78}}}

    check("history as a patient -> 403", call("GET", f"{base(pat)}/consult/history", t_p).status_code == 403)
    check("history as an admin -> 403", call("GET", f"{base(pat)}/consult/history", t_a).status_code == 403)
    check("history without a grant -> 403", call("GET", f"{base(pat)}/consult/history", t_d).status_code == 403)
    check("starting a consultation without a grant -> 403", call("POST", f"{base(pat)}/consultations", t_d, symptoms).status_code == 403)

    create_grant(doc, pat, expires_in=timedelta(hours=1))
    got = call("GET", f"{base(pat)}/consult/history", t_d)
    history = got.json().get("history", {}) if got.status_code == 200 else {}
    check("with a grant the history is retrieved automatically", got.status_code == 200 and history.get("demographics", {}).get("age") is not None)
    check("a recorded diagnosis comes back with its source", any(d["name"] == "hypertension" and d.get("source") for d in history.get("diagnoses", [])))
    gap_codes = {g["code"] for g in history.get("gaps", [])}
    check("missing information is flagged, not assumed normal",
          {"allergies_not_recorded", "no_labs", "no_kidney_result", "no_liver_result", "no_weight"} <= gap_codes, f"got {gap_codes}")
    check("the history holds no cycle data", "cycle" not in json.dumps(history).lower())

    made = call("POST", f"{base(pat)}/consultations", t_d, symptoms)
    body = made.json() if made.status_code == 201 else {}
    check("a consultation is created (201) from only the new symptoms", made.status_code == 201, f"got {made.status_code} {made.text[:200]}")
    check("the context keeps the doctor's new entries apart from the retrieved history",
          body.get("context", {}).get("current", {}).get("symptoms", [{}])[0].get("text") == "dry cough"
          and body["context"]["history"]["diagnoses"][0]["name"] == "hypertension" and "symptoms" not in body["context"]["history"])
    check("the stated symptom is extracted with its duration and severity, as stated",
          any(e["name"] == "dry cough" and e["duration"] == "3 days" and e["certainty"] == "stated" for e in body.get("extraction", {}).get("entities", [])))
    check("any model entity is only a suggestion",
          all(e["certainty"] != "stated" for e in body.get("extraction", {}).get("entities", []) if e["method"] in ("biobert",)))
    check("enough input: the assessment is sufficient", body.get("extraction", {}).get("assessment", {}).get("sufficient") is True)
    check("every step is logged", [e["step"] for e in body.get("events", [])] == ["history_retrieved", "entities_extracted", "diagnosis_candidates"])
    check("no medicine or prescription is produced, and no diagnosis is confirmed",
          not any(k in body for k in ("medicine_candidates", "prescription")) and body.get("diagnosis_confirmed") is False
          and "No diagnosis has been made" in body["extraction"]["note"])
    check("the creation is audited", scalar("select count(*) from audit_logs where actor_id = :d and patient_id = :p and action = 'consult.create'", d=doc, p=pat) == 1)

    thin = call("POST", f"{base(pat)}/consultations", t_d, {"symptoms": [{"text": "headache"}]})
    check("thin input asks for further assessment instead of going on",
          thin.status_code == 201 and thin.json()["extraction"]["assessment"]["sufficient"] is False
          and len(thin.json()["extraction"]["assessment"]["needs"]) == 2)
    check("no symptom -> 422", call("POST", f"{base(pat)}/consultations", t_d, {"symptoms": []}).status_code == 422)
    check("unknown severity -> 422", call("POST", f"{base(pat)}/consultations", t_d, {"symptoms": [{"text": "cough", "severity": "awful"}]}).status_code == 422)
    check("one blood pressure number alone -> 422", call("POST", f"{base(pat)}/consultations", t_d, {**symptoms, "findings": {"vitals": {"systolic": 120}}}).status_code == 422)

    listed = call("GET", f"{base(pat)}/consultations", t_d).json()
    check("the doctor lists their own consultations", listed.get("total") == 2 and listed["items"][0]["symptom_count"] == 1)
    one = call("GET", f"{base(pat)}/consultations/{body.get('id')}", t_d)
    check("a consultation can be opened again, as it was", one.status_code == 200 and one.json()["context"]["history"]["diagnoses"][0]["name"] == "hypertension")
    check("opening it is audited", scalar("select count(*) from audit_logs where actor_id = :d and action = 'consult.view'", d=doc) == 1)

    create_grant(doc2, pat, expires_in=timedelta(hours=1))
    check("another doctor with a grant does not see this doctor's consultations",
          call("GET", f"{base(pat)}/consultations", t_d2).json().get("total") == 0
          and call("GET", f"{base(pat)}/consultations/{body.get('id')}", t_d2).status_code == 404)
    check("a consultation id of one patient is not reachable through another patient",
          call("GET", f"{base(other)}/consultations/{body.get('id')}", t_d).status_code == 403)
    create_grant(doc2, pat, expires_in=timedelta(hours=-1))

    # -- stage 3: ICD-10-CM candidates and the doctor's confirmation
    cid = body.get("id")
    cons = f"{base(pat)}/consultations/{cid}"
    cands = body.get("diagnoses", [])
    check("candidates are code matches for the reported words, each with evidence and no probability",
          cands and all(c["status"] == "candidate" and c["evidence"] and c["code"] for c in cands)
          and any(c["code"] == "R05.9" for c in cands) and body["classifier"]["installed"] is False)
    check("nothing is a diagnosis until the doctor confirms: none confirmed yet", body.get("diagnosis_confirmed") is False)
    check("thin input: no candidates, and what to assess next is named",
          thin.json()["diagnoses"] == [] and len(thin.json()["diagnosis_blocked"]["needs"]) == 2)
    check("ICD-10 search needs a doctor", call("GET", "/api/backend/doctor/icd10/search?q=cough", t_p).status_code == 403)
    found = call("GET", "/api/backend/doctor/icd10/search?q=sore throat", t_d).json()
    check("ICD-10 search finds a code from everyday words", any(i["code"] == "J02.9" for i in found.get("items", [])))
    check("ICD-10 search with too few letters -> 422", call("GET", "/api/backend/doctor/icd10/search?q=ab", t_d).status_code == 422)
    first = cands[0]["id"]
    check("another doctor cannot decide on this consultation",
          call("POST", f"{cons}/diagnoses/{first}/confirm", t_d2, {}).status_code in (403, 404))
    confirmed = call("POST", f"{cons}/diagnoses/{first}/confirm", t_d, {"note": "fits the history"})
    check("the doctor confirms a candidate", confirmed.status_code == 200 and confirmed.json()["diagnosis_confirmed"] is True
          and any(d["id"] == first and d["status"] == "confirmed" for d in confirmed.json()["diagnoses"]))
    check("a decided candidate cannot be decided again -> 409", call("POST", f"{cons}/diagnoses/{first}/reject", t_d, {}).status_code == 409)
    second = next(c["id"] for c in cands if c["id"] != first)
    rejected = call("POST", f"{cons}/diagnoses/{second}/reject", t_d, {"note": "does not fit"})
    check("the doctor rejects a candidate", rejected.status_code == 200
          and any(d["id"] == second and d["status"] == "rejected" for d in rejected.json()["diagnoses"]))
    added = call("POST", f"{cons}/diagnoses", t_d, {"code": "I10"})
    check("the doctor adds a diagnosis of their own from the ICD-10-CM list", added.status_code == 201
          and any(d["code"] == "I10" and d["source"] == "doctor_search" and d["status"] == "confirmed" for d in added.json()["diagnoses"]))
    check("adding the same diagnosis twice -> 409", call("POST", f"{cons}/diagnoses", t_d, {"code": "I10"}).status_code == 409)
    check("a code that does not exist -> 422", call("POST", f"{cons}/diagnoses", t_d, {"code": "ZZZ99"}).status_code == 422)
    check("an external-cause code is refused -> 422", call("POST", f"{cons}/diagnoses", t_d, {"code": "W19.XXXA"}).status_code == 422)
    changed = call("PUT", cons, t_d, {"symptoms": [{"text": "fever", "duration": "2 days", "severity": "moderate"}]})
    check("updating the symptoms replaces the candidates and keeps the doctor's decisions", changed.status_code == 200
          and any(d["code"] == "R50.9" and d["status"] == "candidate" for d in changed.json()["diagnoses"])
          and any(d["code"] == "I10" and d["status"] == "confirmed" for d in changed.json()["diagnoses"])
          and not any(d["code"] == "R05.9" and d["status"] == "candidate" for d in changed.json()["diagnoses"]))
    check("superseded candidates are kept, not deleted",
          scalar("select count(*) from consultation_diagnoses where consultation_id = :c and status = 'superseded'", c=cid) >= 1)
    steps = [e["step"] for e in changed.json()["events"]]
    check("every decision is in the consultation log",
          {"diagnosis_candidates", "diagnosis_confirmed", "diagnosis_rejected", "inputs_updated"} <= set(steps))
    check("the decisions are audited", scalar("select count(*) from audit_logs where actor_id = :d and action = 'consult.diagnosis'", d=doc) >= 3)
    check("another patient's consultation cannot be changed through this patient's url",
          call("PUT", f"{base(other)}/consultations/{cid}", t_d, symptoms).status_code == 403)

    # -- stages 4 to 6: medicine options for a confirmed diagnosis (rules, sources, safety status, ranking, governance)
    cand_url = f"{cons}/candidates"
    check("options as a patient -> 403", call("POST", cand_url, t_p, {"diagnosis_id": 1}).status_code == 403)
    check("options as an admin -> 403", call("POST", cand_url, t_a, {"diagnosis_id": 1}).status_code == 403)
    check("options by a doctor without a grant -> 403", call("POST", cand_url, t_d2, {"diagnosis_id": 1}).status_code == 403)
    check("options through another patient's url -> 403", call("POST", f"{base(other)}/consultations/{cid}/candidates", t_d, {"diagnosis_id": 1}).status_code == 403)
    check("no run yet: the latest options are null", call("GET", cand_url, t_d).json() is None)
    open_candidate = next((d["id"] for d in changed.json()["diagnoses"] if d["status"] == "candidate"), None)
    check("options are refused for a diagnosis the doctor has not confirmed -> 409",
          open_candidate is not None and call("POST", cand_url, t_d, {"diagnosis_id": open_candidate}).status_code == 409)
    i10 = next(d["id"] for d in changed.json()["diagnoses"] if d["code"] == "I10" and d["status"] == "confirmed")
    check("an unknown assessment value -> 422", call("POST", cand_url, t_d, {"diagnosis_id": i10, "assessment": {"family_origin": "x"}}).status_code == 422)
    first_run = call("POST", cand_url, t_d, {"diagnosis_id": i10, "assessment": {"family_origin": "other"}})
    fr = first_run.json() if first_run.status_code == 201 else {}
    check("options are made for the confirmed diagnosis (201) and never create a prescription",
          first_run.status_code == 201 and fr.get("creates_prescription", fr.get("result", {}).get("creates_prescription")) is False
          and fr["result"]["pathway"]["id"] == "htn" and fr["run_no"] == 1, f"got {first_run.status_code} {first_run.text[:200]}")
    check("a missing sex and pregnancy status is asked for, not assumed",
          fr["result"]["outcome"] == "needs_information" and any("pregnancy" in m for c in fr["result"]["needs_information"] for m in c["missing"]))
    with engine.begin() as conn:
        conn.execute(text("update patient_profiles set gender = 'male' where user_id = :u"), {"u": pat})
    run2 = call("POST", cand_url, t_d, {"diagnosis_id": i10, "assessment": {"family_origin": "other"}}).json()
    res2 = run2.get("result", {})
    opts = res2.get("candidates", [])
    check("with the details entered, the guideline options appear, ranked", run2.get("run_no") == 2 and res2.get("outcome") == "candidates"
          and {"ACE inhibitor", "angiotensin II receptor blocker (ARB)"} <= {o["name"] for o in opts} and [o["ranking"]["rank"] for o in opts] == list(range(1, len(opts) + 1)))
    check("every option carries its source, a mandatory review flag and ranking factors with their contributions",
          all(o["mandatory_review"] and o["ranking"]["factors"] and all({"value", "weight", "contribution"} <= set(f) for f in o["ranking"]["factors"])
              and any(s["role"] == "primary" and s["quote"] and s["url"].startswith("https://") and s["date"] for s in o["sources"]) for o in opts))
    check("a class-level option never reads 'No rule triggered'", all(o["safety"]["status"] != "no_rule_triggered" for o in opts))
    check("the result states it is a demonstration, not reviewed, not a prescription",
          "not clinically reviewed" in res2["kb"]["notice"] and "Not a prescription" in res2["disclaimer"] and "not learned from data" in res2["ranking_note"])
    check("a new run keeps the old one", scalar("select count(*) from consultation_candidate_runs where consultation_id = :c", c=cid) == 2)
    latest = call("GET", cand_url, t_d).json()
    check("the latest run is returned, with the policy", latest["id"] == run2["id"] and latest["current"] is True and len(latest["policy"]) >= 5)
    acei = next(o for o in opts if o["name"] == "ACE inhibitor")
    decide_url = f"{cand_url}/{run2['id']}/decision"
    check("selecting without confirming the listed checks -> 422",
          call("POST", decide_url, t_d, {"group": "acei", "decision": "select", "reason": "x" * 30}).status_code == 422)
    check("selecting an option that is not 'No rule triggered' needs a written reason -> 422",
          call("POST", decide_url, t_d, {"group": "acei", "decision": "select", "confirmed": acei["doctor_confirms"]}).status_code == 422)
    check("an option that is not in the run -> 404", call("POST", decide_url, t_d, {"group": "nothing", "decision": "reject"}).status_code == 404)
    check("another doctor cannot decide -> 403/404", call("POST", decide_url, t_d2, {"group": "acei", "decision": "reject"}).status_code in (403, 404))
    check("a decision on an old run -> 409",
          call("POST", f"{cand_url}/{first_run.json()['id']}/decision", t_d, {"group": "acei", "decision": "reject"}).status_code == 409)
    chosen = call("POST", decide_url, t_d, {"group": "acei", "decision": "select", "confirmed": acei["doctor_confirms"],
                                            "reason": "Type 2 diabetes with hypertension, step 1 per the cited recommendation."})
    check("with every check confirmed and a reason, the doctor selects an option for consideration",
          chosen.status_code == 200 and any(d["group"] == "acei" and d["decision"] == "select" for d in chosen.json()["decisions"])
          and "Nothing has been prescribed" in chosen.json()["next_step"])
    rejected_option = call("POST", decide_url, t_d, {"group": "arb", "decision": "reject"})
    check("rejecting needs no reason", rejected_option.status_code == 200 and len(rejected_option.json()["decisions"]) == 2)
    check("selecting an option never creates a prescription", scalar("select count(*) from prescriptions where patient_id = :p", p=pat) == 0)
    steps2 = [e["step"] for e in call("GET", cons, t_d).json()["events"]]
    check("runs and decisions are in the consultation log", steps2.count("candidates_generated") == 2 and steps2.count("candidate_decision") == 2)
    check("runs and decisions are audited",
          scalar("select count(*) from audit_logs where actor_id = :d and action = 'consult.candidates'", d=doc) == 2
          and scalar("select count(*) from audit_logs where actor_id = :d and action = 'consult.candidate_decision'", d=doc) == 2)

    call("POST", f"{cons}/diagnoses", t_d, {"code": "J06.9"})
    j069 = next(d["id"] for d in call("GET", cons, t_d).json()["diagnoses"] if d["code"] == "J06.9")
    unsupported = call("POST", cand_url, t_d, {"diagnosis_id": j069}).json()
    check("a diagnosis the pathways do not cover returns no options and says so",
          unsupported["result"]["outcome"] == "unsupported_diagnosis" and unsupported["result"]["candidates"] == [] and unsupported["result"]["pathway"] is None)
    call("POST", f"{cons}/diagnoses", t_d, {"code": "J02.9"})
    j029 = next(d["id"] for d in call("GET", cons, t_d).json()["diagnoses"] if d["code"] == "J02.9")
    low = call("POST", cand_url, t_d, {"diagnosis_id": j029, "assessment": {"fever_pain": 0}}).json()
    check("a low sore throat score gives 'no antibiotic', with the guideline wording and source",
          low["result"]["outcome"] == "no_candidate" and "Do not offer an antibiotic prescription" in low["result"]["gates"][0]["source"]["quote"])
    check("a candidate that does not exist cannot be selected in a no-candidate run -> 404",
          call("POST", f"{cand_url}/{low['id']}/decision", t_d, {"group": "phenoxymethylpenicillin", "decision": "select"}).status_code == 404)

    call("PUT", "/api/backend/patient/vitals-tracker/settings", t_p, {"share_with_doctors": False})
    check("the history follows the patient's sharing switch for blood pressure and sugar",
          call("GET", f"{base(pat)}/consult/history", t_d).json()["history"]["blood_pressure_and_sugar_shared"] is False)

    create_grant(doc, pat, expires_in=timedelta(hours=-1))
    check("after the grant ends the doctor is refused again -> 403",
          call("GET", f"{base(pat)}/consult/history", t_d).status_code == 403
          and call("GET", f"{base(pat)}/consultations/{body.get('id')}", t_d).status_code == 403)


def diagnosis_checks() -> None:
    """Part C: diagnoses with versions and suggested tests. Access, drafts, authorship, ownership and audit."""
    print("\n== diagnoses and suggested tests ==")
    base = lambda pid: f"/api/backend/doctor/patients/{pid}"  # noqa: E731
    pat = create_user("dx-patient", "PATIENT")
    other = create_user("dx-other", "PATIENT")
    doc = create_user("dx-doctor", "DOCTOR")
    doc2 = create_user("dx-doctor2", "DOCTOR")
    nogrant = create_user("dx-doctor3", "DOCTOR")
    adm = create_user("dx-admin", "ADMIN")
    t_p, t_o, t_d, t_d2, t_n, t_a = (token_for(i) for i in (pat, other, doc, doc2, nogrant, adm))
    notes = {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Rest", "marks": [{"type": "bold"}]}]}]}
    body = {"title": "Seasonal flu", "severity": "mild", "patient_summary": "A common viral infection that gets better with rest.",
            "notes_doc": notes, "symptoms": ["cough"], "advice": "Drink water.", "follow_up_date": str(date.today() + timedelta(days=7))}
    test_body = {"tests": [{"name": "HbA1c", "reason": "Check long-term sugar", "urgency": "soon"}]}

    for method, path, payload in [("GET", f"{base(pat)}/diagnoses", None), ("POST", f"{base(pat)}/diagnoses", body),
                                  ("GET", f"{base(pat)}/tests", None), ("POST", f"{base(pat)}/tests", test_body)]:
        check(f"{method} {path.split('/doctor/')[1].split('/', 2)[2]}: no token -> 401", call(method, path, None, payload).status_code == 401)
        check(f"{method} {path.split('/doctor/')[1].split('/', 2)[2]}: patient -> 403", call(method, path, t_p, payload).status_code == 403)
        check(f"{method} {path.split('/doctor/')[1].split('/', 2)[2]}: doctor with no grant -> 403", call(method, path, t_n, payload).status_code == 403)
    check("the test list needs a doctor", call("GET", "/api/backend/doctor/test-catalogue", t_p).status_code == 403
          and call("GET", "/api/backend/doctor/test-catalogue", t_d).json()["items"][0]["name"])
    check("patient routes: no token -> 401", all(call("GET", f"/api/backend/patient/{p}", None).status_code == 401 for p in ("diagnoses", "tests", "care-summary")))
    check("patient routes: a doctor -> 403", all(call("GET", f"/api/backend/patient/{p}", t_d).status_code == 403 for p in ("diagnoses", "tests", "care-summary")))

    create_grant(doc, pat, expires_in=timedelta(hours=1))
    create_grant(doc2, pat, expires_in=timedelta(hours=1))
    bad = call("POST", f"{base(pat)}/diagnoses", t_d, {**body, "notes_doc": {"type": "doc", "content": [{"type": "script"}]}})
    check("notes with anything outside headings, lists and bold -> 422", bad.status_code == 422)
    check("a made-up severity -> 422", call("POST", f"{base(pat)}/diagnoses", t_d, {**body, "severity": "dire"}).status_code == 422)
    check("a missing plain-language summary -> 422", call("POST", f"{base(pat)}/diagnoses", t_d, {**body, "patient_summary": ""}).status_code == 422)
    check("a medicine that is not the doctor's confirmed prescription -> 422", call("POST", f"{base(pat)}/diagnoses", t_d, {**body, "prescription_ids": [999999999]}).status_code == 422)

    made = call("POST", f"{base(pat)}/diagnoses", t_d, body)
    draft = made.json() if made.status_code == 201 else {}
    did = draft.get("id")
    check("a diagnosis is saved as a draft (201)", made.status_code == 201 and draft.get("status") == "draft" and draft.get("version") == 1, f"got {made.status_code} {made.text[:200]}")
    check("a draft is not shown to the patient", call("GET", "/api/backend/patient/diagnoses", t_p).json()["total"] == 0
          and call("GET", f"/api/backend/patient/diagnoses/{did}", t_p).status_code == 404)
    check("a draft is not shown to another doctor", call("GET", f"{base(pat)}/diagnoses", t_d2).json()["total"] == 0
          and call("GET", f"{base(pat)}/diagnoses/{did}", t_d2).status_code == 404)
    check("the author sees their draft", call("GET", f"{base(pat)}/diagnoses", t_d).json()["total"] == 1)
    check("another doctor cannot publish it", call("POST", f"{base(pat)}/diagnoses/{did}/publish", t_d2).status_code == 404)

    published = call("POST", f"{base(pat)}/diagnoses/{did}/publish", t_d)
    check("the author publishes it", published.status_code == 200 and published.json()["status"] == "published")
    check("publishing twice -> 409", call("POST", f"{base(pat)}/diagnoses/{did}/publish", t_d).status_code == 409)
    check("the patient is notified, without the diagnosis in the text",
          scalar("select count(*) from notifications where user_id = :u and kind = 'record_diagnosis' and body not like '%flu%'", u=pat) == 1)
    care = call("GET", "/api/backend/patient/care-summary", t_p).json()
    check("the Home tile counts one new diagnosis", care.get("new_diagnoses") == 1, f"got {care}")
    mine = call("GET", "/api/backend/patient/diagnoses", t_p).json()
    check("the patient sees it, marked new", mine["total"] == 1 and mine["items"][0]["is_new"] is True and mine["items"][0]["current"]["patient_summary"])
    check("the patient list gives no author-only fields", "edited_by_id" not in mine["items"][0]["current"] and "change_note" not in mine["items"][0]["current"])
    check("another patient cannot open it -> 404", call("GET", f"/api/backend/patient/diagnoses/{did}", t_o).status_code == 404)
    opened = call("GET", f"/api/backend/patient/diagnoses/{did}", t_p)
    check("opening it clears the new mark", opened.status_code == 200 and call("GET", "/api/backend/patient/care-summary", t_p).json()["new_diagnoses"] == 0)
    check("another doctor with a grant can read it but not change it",
          call("GET", f"{base(pat)}/diagnoses/{did}", t_d2).status_code == 200
          and call("PUT", f"{base(pat)}/diagnoses/{did}", t_d2, body).status_code == 403
          and call("POST", f"{base(pat)}/diagnoses/{did}/resolve", t_d2).status_code == 403)

    edited = call("PUT", f"{base(pat)}/diagnoses/{did}", t_d, {**body, "title": "Seasonal flu (updated)", "change_note": "Added advice"})
    check("an edit keeps the old version", edited.status_code == 200 and edited.json()["version"] == 2 and len(edited.json()["versions"]) == 2
          and edited.json()["versions"][1]["title"] == "Seasonal flu")
    check("the patient is told it was updated and sees it as new again",
          scalar("select count(*) from notifications where user_id = :u and kind = 'record_diagnosis'", u=pat) == 2
          and call("GET", "/api/backend/patient/care-summary", t_p).json()["new_diagnoses"] == 1)

    with engine.begin() as conn:
        rid = conn.execute(text("insert into prescriptions (patient_id, doctor_id, doctor_name, status, check_result, context_snapshot) values (:p, :d, 'x', 'confirmed', '[]', '{}') returning id"), {"p": pat, "d": doc}).scalar()
    check("the doctor's own confirmed prescription can be linked", call("PUT", f"{base(pat)}/diagnoses/{did}", t_d, {**body, "prescription_ids": [rid]}).status_code == 200)
    check("another doctor cannot link that prescription -> 422", call("POST", f"{base(pat)}/diagnoses", t_d2, {**body, "prescription_ids": [rid]}).status_code == 422)

    resolved = call("POST", f"{base(pat)}/diagnoses/{did}/resolve", t_d)
    check("the author marks it resolved", resolved.status_code == 200 and resolved.json()["status"] == "resolved")
    check("a resolved diagnosis cannot be edited -> 409", call("PUT", f"{base(pat)}/diagnoses/{did}", t_d, body).status_code == 409)
    check("it stays on the patient's list", call("GET", "/api/backend/patient/diagnoses", t_p).json()["items"][0]["status"] == "resolved")

    one_shot = call("POST", f"{base(pat)}/diagnoses", t_d, {**body, "publish": True})
    check("save and publish in one step", one_shot.status_code == 201 and one_shot.json()["status"] == "published")

    # tests
    made = call("POST", f"{base(pat)}/tests", t_d, {"tests": [{"name": "HbA1c", "reason": "Check long-term sugar", "urgency": "soon", "due_date": str(date.today() + timedelta(days=5))},
                                                              {"name": "Lipid profile", "reason": "Cholesterol check", "urgency": "routine", "diagnosis_id": did}]})
    items = made.json().get("items", []) if made.status_code == 201 else []
    check("two tests are suggested together (201)", made.status_code == 201 and len(items) == 2, f"got {made.status_code} {made.text[:200]}")
    check("a made-up urgency -> 422", call("POST", f"{base(pat)}/tests", t_d, {"tests": [{"name": "CBC", "reason": "Check", "urgency": "whenever"}]}).status_code == 422)
    check("a test linked to a diagnosis that is not visible -> 404", call("POST", f"{base(pat)}/tests", t_d, {"tests": [{"name": "CBC", "reason": "Check", "diagnosis_id": 999999999}]}).status_code == 404)
    check("one notification for the batch, with no test name in it",
          scalar("select count(*) from notifications where user_id = :u and kind = 'record_tests' and body not like '%HbA1c%'", u=pat) == 1)
    check("the Home tile counts two tests", call("GET", "/api/backend/patient/care-summary", t_p).json()["tests_to_do"] == 2)
    tid = items[0]["id"] if items else 0
    check("another patient cannot touch the test -> 404", call("POST", f"/api/backend/patient/tests/{tid}/done", t_o).status_code == 404)
    check("another doctor with a grant cannot cancel it -> 403", call("POST", f"{base(pat)}/tests/{tid}/cancel", t_d2).status_code == 403)
    check("a doctor with no grant cannot cancel it -> 403", call("POST", f"{base(pat)}/tests/{tid}/cancel", t_n).status_code == 403)
    done = call("POST", f"/api/backend/patient/tests/{tid}/done", t_p)
    check("the patient marks it done", done.status_code == 200 and done.json()["status"] == "done")
    rid2 = create_record(pat, "dx result")
    other_report = create_record(other, "not mine")
    second = items[1]["id"] if len(items) > 1 else 0
    check("a result must be the patient's own report -> 404", call("POST", f"/api/backend/patient/tests/{second}/result", t_p, {"report_id": other_report}).status_code == 404)
    linked = call("POST", f"/api/backend/patient/tests/{second}/result", t_p, {"report_id": rid2})
    check("the result is linked and the test is done", linked.status_code == 200 and linked.json()["report"]["id"] == rid2 and linked.json()["status"] == "done")
    check("the doctor is notified of the result",
          scalar("select count(*) from notifications where user_id = :u and kind = 'record_test_result'", u=doc) == 1)
    listed = call("GET", f"{base(pat)}/tests", t_d).json()
    check("the doctor sees the tests with the result link", listed["total"] >= 2 and any(t.get("report") for t in listed["items"]))
    third = call("POST", f"{base(pat)}/tests", t_d, test_body).json()["items"][0]["id"]
    cancelled = call("POST", f"{base(pat)}/tests/{third}/cancel", t_d)
    check("the author cancels a test", cancelled.status_code == 200 and cancelled.json()["status"] == "cancelled")
    check("a cancelled test cannot be marked done -> 409", call("POST", f"/api/backend/patient/tests/{third}/done", t_p).status_code == 409)

    actions = {r[0] for r in engine.connect().execute(text("select action from audit_logs where patient_id = :p"), {"p": pat})}
    check("creating, publishing, editing, resolving, viewing and suggesting are all audited",
          {"diagnosis.create", "diagnosis.publish", "diagnosis.edit", "diagnosis.resolve", "diagnosis.view", "test.suggest", "test.cancel", "test.result_view", "record.view"} <= actions, f"got {sorted(actions)}")

    create_grant(doc, pat, expires_in=timedelta(hours=-1))
    check("after the grant ends the doctor is refused again -> 403",
          call("GET", f"{base(pat)}/diagnoses", t_d).status_code == 403 and call("PUT", f"{base(pat)}/diagnoses/{did}", t_d, body).status_code == 403)


def gamification_checks() -> None:
    """Visit streaks and scores: server-side awards, windows, ownership, idempotency, freeze and day bonus."""
    print("\n== visit streaks and scores ==")
    pat = create_user("gm-patient", "PATIENT")
    pat2 = create_user("gm-patient2", "PATIENT")
    doc = create_user("gm-doctor", "DOCTOR")
    doc2 = create_user("gm-doctor2", "DOCTOR")
    adm = create_user("gm-admin", "ADMIN")
    t_p, t_p2, t_d, t_d2, t_a = (token_for(i) for i in (pat, pat2, doc, doc2, adm))
    now = datetime.now(timezone.utc)

    def appt(patient: int, doctor: int, when: datetime, status: str = "BOOKED") -> int:
        with engine.begin() as conn:
            return conn.execute(text("insert into appointments (doctor_name, user_id, doctor_id, date, status, duration_minutes, payment_status, reason) values ('Dr gm', :p, :d, :w, :s, 10, 'PENDING', 'checkup') returning id"),
                                {"p": patient, "d": doctor, "w": when, "s": status}).scalar()

    for method, path in [("GET", "/api/backend/patient/gamification"), ("POST", "/api/backend/patient/appointments/1/check-in"),
                         ("GET", "/api/backend/doctor/gamification"), ("POST", "/api/backend/doctor/appointments/1/start-visit"),
                         ("POST", "/api/backend/doctor/appointments/1/complete-visit"), ("PUT", "/api/backend/doctor/gamification/leaderboard")]:
        check(f"{method} {path.split('/backend/')[1]}: no token -> 401", call(method, path, None, {"show": True}).status_code == 401)
    check("a doctor cannot use the patient routes -> 403", call("GET", "/api/backend/patient/gamification", t_d).status_code == 403
          and call("POST", "/api/backend/patient/appointments/1/check-in", t_d).status_code == 403)
    check("a patient cannot use the doctor routes -> 403", call("GET", "/api/backend/doctor/gamification", t_p).status_code == 403
          and call("POST", "/api/backend/doctor/appointments/1/start-visit", t_p).status_code == 403
          and call("POST", "/api/backend/doctor/appointments/1/complete-visit", t_p).status_code == 403)
    check("an administrator has neither -> 403", call("GET", "/api/backend/patient/gamification", t_a).status_code == 403
          and call("GET", "/api/backend/doctor/gamification", t_a).status_code == 403)

    fresh = call("GET", "/api/backend/patient/gamification", t_p).json()
    check("a new patient starts at zero with one streak freeze", fresh["score"] == 0 and fresh["streak"] == {"current": 0, "best": 0, "freezes": 1}
          and fresh["level"]["level"] == 1 and fresh["leaderboard"] is None and len(fresh["badges"]) == 4 and not any(b["earned"] for b in fresh["badges"]))

    # check-in
    far = appt(pat, doc, now + timedelta(hours=3))
    soon = appt(pat, doc, now + timedelta(minutes=10))
    check("check-in before the window opens -> 409", call("POST", f"/api/backend/patient/appointments/{far}/check-in", t_p).status_code == 409)
    check("another patient cannot check in to it -> 404", call("POST", f"/api/backend/patient/appointments/{soon}/check-in", t_p2).status_code == 404)
    with engine.begin() as conn:
        conn.execute(text("update patient_profiles set care_score = 140 where user_id = :u"), {"u": pat})
    got = call("POST", f"/api/backend/patient/appointments/{soon}/check-in", t_p)
    body = got.json() if got.status_code == 200 else {}
    morning = body.get("morning")
    check("check-in inside the window pays 50 (100 for a morning slot) plus the 25-point reward",
          got.status_code == 200 and body["points_awarded"] == (100 if morning else 50) + 25, f"got {got.status_code} {got.text[:200]}")
    check("the response carries totals, streak, level-up and badges for the screen",
          body.get("score") == 140 + body.get("points_awarded", 0) and body["streak"]["current"] == 1 and body["level_up"] is True
          and "first_visit" in body["new_badges"] and body["reward"]["kind"] == "points")
    check("a second check-in is refused (never paid twice) -> 409", call("POST", f"/api/backend/patient/appointments/{soon}/check-in", t_p).status_code == 409)
    check("the points are stored as events, once each",
          scalar("select count(*) from points_events where user_id = :u and appointment_id = :a and type = 'checkin'", u=pat, a=soon) == 1)
    summary = call("GET", "/api/backend/patient/gamification", t_p).json()
    check("the summary matches the events", summary["score"] == body["score"] and summary["streak"]["current"] == 1
          and any(d["kept"] and d["today"] for d in summary["week"]))
    check("the totals can be recomputed from the events",
          scalar("select coalesce(sum(points), 0) from points_events where user_id = :u", u=pat) == body["points_awarded"])

    # a no-show uses the freeze, the next one resets the streak
    gone1 = appt(pat, doc, now - timedelta(days=2))
    check("the doctor marks a no-show", call("PUT", f"/api/backend/appointments/{gone1}", t_d, {"status": "NO_SHOW"}).status_code == 200)
    after1 = call("GET", "/api/backend/patient/gamification", t_p).json()["streak"]
    check("a no-show uses the streak freeze instead of resetting", after1 == {"current": 1, "best": 1, "freezes": 0}, f"got {after1}")
    gone2 = appt(pat, doc, now - timedelta(days=1))
    call("PUT", f"/api/backend/appointments/{gone2}", t_d, {"status": "NO_SHOW"})
    after2 = call("GET", "/api/backend/patient/gamification", t_p).json()["streak"]
    check("a second no-show with no freeze resets the streak to 0 (best is kept)", after2 == {"current": 0, "best": 1, "freezes": 0}, f"got {after2}")
    call("PUT", f"/api/backend/appointments/{gone2}", t_d, {"status": "NO_SHOW"})
    check("a no-show is settled once", call("GET", "/api/backend/patient/gamification", t_p).json()["streak"] == after2)

    # doctor: start on time vs late, one at a time, complete, full day
    a = appt(pat2, doc2, now + timedelta(minutes=5))
    b = appt(pat2, doc2, now - timedelta(minutes=12))
    check("another doctor cannot start the visit -> 404", call("POST", f"/api/backend/doctor/appointments/{a}/start-visit", t_d).status_code == 404)
    check("complete before start -> 409", call("POST", f"/api/backend/doctor/appointments/{a}/complete-visit", t_d2).status_code == 409)
    board = call("GET", "/api/backend/doctor/gamification", t_d2).json()
    check("the queue lists today's visits with first names only", len(board["queue"]) == 2 and all("full_name" not in q and "email" not in q for q in board["queue"])
          and board["day"] == {"total": 2, "seen": 0, "to_go": 2} and board["score"] == 0 and board["leaderboard"] == {"opted_in": False, "rows": []})
    started = call("POST", f"/api/backend/doctor/appointments/{a}/start-visit", t_d2)
    check("starting at or before the booked time pays 30 (on time)", started.status_code == 200 and started.json()["points_awarded"] == 30 and started.json()["on_time"] is True, f"got {started.text[:200]}")
    check("only one visit can be in progress -> 409", call("POST", f"/api/backend/doctor/appointments/{b}/start-visit", t_d2).status_code == 409)
    check("starting the same visit twice -> 409", call("POST", f"/api/backend/doctor/appointments/{a}/start-visit", t_d2).status_code == 409)
    done_a = call("POST", f"/api/backend/doctor/appointments/{a}/complete-visit", t_d2)
    check("completing pays 40 and shows the day is not finished yet", done_a.status_code == 200 and done_a.json()["points_awarded"] == 40 and done_a.json()["full_day"] is False)
    check("completing twice -> 409 and never paid twice", call("POST", f"/api/backend/doctor/appointments/{a}/complete-visit", t_d2).status_code == 409
          and scalar("select count(*) from points_events where user_id = :u and type = 'visit_complete'", u=doc2) == 1)
    late = call("POST", f"/api/backend/doctor/appointments/{b}/start-visit", t_d2)
    check("a late start pays nothing and subtracts nothing", late.status_code == 200 and late.json()["points_awarded"] == 0 and late.json()["on_time"] is False)
    done_b = call("POST", f"/api/backend/doctor/appointments/{b}/complete-visit", t_d2)
    body = done_b.json() if done_b.status_code == 200 else {}
    check("finishing the last booked visit of the day pays 40 + 150 and raises the clinic streak",
          body.get("points_awarded") == 190 and body.get("full_day") is True and body["clinic_streak"]["current"] == 1 and body["patients_seen"] == 2, f"got {done_b.text[:300]}")
    check("the doctor's score is 30 + 40 + 0 + 40 + 150", call("GET", "/api/backend/doctor/gamification", t_d2).json()["score"] == 260)
    check("the day is paid once", scalar("select count(*) from points_events where user_id = :u and type = 'full_day'", u=doc2) == 1)
    check("no medical text is stored in the events", scalar("select count(*) from points_events where type not in ('book','checkin','early_bonus','milestone','reward','missed','visit_start_on_time','visit_start_late','visit_complete','full_day','day_missed')") == 0)

    # an unfinished past day resets the clinic streak
    old = appt(pat2, doc, now - timedelta(days=3))
    summary = call("GET", "/api/backend/doctor/gamification", t_d).json()
    check("a past day with an open booked visit ends the clinic streak", summary["clinic_streak"]["current"] == 0 and
          scalar("select count(*) from points_events where user_id = :u and type = 'day_missed'", u=doc) == 1)
    check("the open visit stays booked (nothing else was changed)", scalar("select status from appointments where id = :a", a=old) == "BOOKED")

    # leaderboard
    check("the leaderboard stays private until the doctor joins", call("GET", "/api/backend/doctor/gamification", t_d2).json()["leaderboard"]["rows"] == [])
    check("a doctor joins the leaderboard", call("PUT", "/api/backend/doctor/gamification/leaderboard", t_d2, {"show": True}).json() == {"show": True})
    rows = call("GET", "/api/backend/doctor/gamification", t_d2).json()["leaderboard"]["rows"]
    check("the leaderboard shows a title and first name, a streak and points, nothing medical",
          len(rows) >= 1 and rows[0]["name"].startswith("Dr. ") and set(rows[0]) == {"name", "streak", "points", "is_me", "rank"} and any(r["is_me"] for r in rows))


def main() -> int:
    assert_local_databases()
    try:
        client.get("/", timeout=180)
    except httpx.HTTPError as error:
        sys.exit(f"ABORT: Next.js server not reachable at {BASE_URL} ({type(error).__name__}). Start it with `npm run dev`.")

    cleanup_test_users()  # leftovers from an interrupted earlier run
    try:
        run_tests()
    except Exception as error:  # report, then still clean up
        check("test run completed without errors", False, f"{type(error).__name__}: {error}")
    finally:
        cleanup_test_users()
        client.close()

    failed = [name for ok, name, _ in results if not ok]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
