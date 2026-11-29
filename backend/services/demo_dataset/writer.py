"""Writes the synthetic demo dataset to a database, counts it, and removes it again (scripts/demo_dataset.py).

Everything the dataset creates belongs to a demo user (an email ending @demo.noramedlink.test), so `remove` can find
all of it from those users alone and never touches another row. All inserts run in one transaction: a failed seed
leaves nothing behind.
"""

from __future__ import annotations

import json
import random
import secrets
from datetime import datetime, time, timedelta
from typing import Any

from sqlalchemy import delete, insert, select, text
from sqlalchemy.engine import Connection

from auth import hash_password
from models import (
    Appointment,
    AppointmentReview,
    AuditLog,
    BodyMeasurement,
    DoctorAvailability,
    DoctorProfile,
    HomeVisitOffer,
    HomeVisitRequest,
    Medication,
    MedicineReminder,
    Notification,
    PatientHealthEntry,
    PatientProfile,
    PatientReport,
    PatientVital,
    Payment,
    ReminderLog,
    User,
    Vitals,
)
from services import clock
from services.demo_dataset import Dataset, names
from services.demo_dataset.doctors import PMDC_NOTE, PMDC_SOURCE
from services.demo_dataset.reports import structured

BATCH = 1000
DEMO_LIKE = f"%@{names.DOMAIN}"
DOCTOR_LINK = "/dashboard/doctor#home-visits"
PATIENT_LINK = "/emergency"
# The retired seed (scripts/home_visit_demo.py) made 16 [DEMO] doctors with these markers; this seed replaces them.
OLD_EMAIL_LIKE = "demo-homevisit-%@example.test"
OLD_NAME_LIKE = "[DEMO] %"


def _insert(conn: Connection, model, rows: list[dict[str, Any]], returning: bool = False) -> list[int]:
    """Bulk insert in batches; with `returning`, the new ids in row order."""
    ids: list[int] = []
    for start in range(0, len(rows), BATCH):
        chunk = rows[start : start + BATCH]
        if returning:
            ids += list(conn.execute(insert(model).returning(model.id), chunk).scalars())
        else:
            conn.execute(insert(model), chunk)
    return ids


def demo_user_ids(conn: Connection) -> list[int]:
    return list(conn.execute(select(User.id).where(User.email.like(DEMO_LIKE))).scalars())


def old_user_ids(conn: Connection) -> list[int]:
    """The 16 [DEMO] doctors of the retired scripts/home_visit_demo.py, which this seed replaces."""
    return list(
        conn.execute(
            select(User.id).where(User.email.like(OLD_EMAIL_LIKE), User.full_name.like(OLD_NAME_LIKE))
        ).scalars()
    )


def remove(conn: Connection) -> dict[str, int]:
    """Delete the demo users and everything that belongs to them, plus the doctors of the retired seed.
    Returns what was deleted. Rows of any other user are not touched (an audit row that mentions a demo user as its
    actor or its patient goes too; foreign keys carry the rest)."""
    ids = demo_user_ids(conn) + old_user_ids(conn)
    if not ids:
        return {"users": 0, "audit_logs": 0}
    audit = conn.execute(delete(AuditLog).where(AuditLog.actor_id.in_(ids) | AuditLog.patient_id.in_(ids))).rowcount
    # Visits of a demo patient go with the patient (cascade); a real patient's visit that a demo doctor took keeps its
    # row and loses the doctor reference (SET NULL), so no real record is deleted here.
    users = conn.execute(delete(User).where(User.id.in_(ids))).rowcount
    return {"users": users, "audit_logs": audit}


def _created(index: int, as_of: datetime, low: int, high: int) -> datetime:
    return as_of - timedelta(
        days=random.Random(index).randint(low, high), hours=random.Random(index + 7).randint(0, 20)
    )


def write(conn: Connection, data: Dataset, logins: dict[str, str]) -> dict[str, int]:
    """Insert the whole dataset. `logins` maps "patient", "doctor" and "admin" to the passwords of the three demo
    accounts; every other demo account gets a password nobody can use. Returns the rows written per table."""
    as_of = data.as_of
    unusable = lambda: f"demo-unusable-{secrets.token_hex(16)}"  # noqa: E731 - not a bcrypt hash: nobody can sign in
    counts: dict[str, int] = {}

    def note(table: str, rows: list) -> None:
        counts[table] = counts.get(table, 0) + len(rows)

    # ---- users ----
    admin_row = {
        "full_name": f"{names.NAME_PREFIX}Administrator", "email": names.ADMIN_EMAIL, "role": "ADMIN",
        "hashed_password": hash_password(logins["admin"]), "phone": names.ADMIN_PHONE, "is_active": True,
        "is_email_verified": True, "is_identity_verified": True, "email_reminders": False, "created_at": as_of - timedelta(days=700),
    }  # fmt: skip
    doctor_rows = [
        {
            "full_name": d.full_name, "email": d.email, "role": "DOCTOR", "phone": d.phone, "is_active": True,
            "hashed_password": hash_password(logins["doctor"]) if d.login else unusable(),
            "is_email_verified": True, "is_identity_verified": True, "email_reminders": False,
            "created_at": _created(d.index, as_of, 60, 700),
        }
        for d in data.doctors
    ]  # fmt: skip
    patient_rows = [
        {
            "full_name": p.full_name, "email": p.email, "role": "PATIENT", "phone": p.phone, "is_active": True,
            "hashed_password": hash_password(logins["patient"]) if p.login else unusable(),
            "is_email_verified": True, "is_identity_verified": True, "email_reminders": False,
            "created_at": _created(10_000 + p.index, as_of, 30, 540),
        }
        for p in data.patients
    ]  # fmt: skip
    admin_id = _insert(conn, User, [admin_row], returning=True)[0]
    doctor_ids = dict(
        zip((d.index for d in data.doctors), _insert(conn, User, doctor_rows, returning=True), strict=True)
    )
    patient_ids = dict(
        zip((p.index for p in data.patients), _insert(conn, User, patient_rows, returning=True), strict=True)
    )
    note("users", [0] * (1 + len(doctor_rows) + len(patient_rows)))

    # ---- doctors: profile, weekly hours, simulated PMDC verification and its audit rows ----
    profile_rows = []
    for d in data.doctors:
        checked = _created(d.index, as_of, 20, 600)
        profile_rows.append(
            {
                "user_id": doctor_ids[d.index], "pmdc_number": d.pmdc_number, "specialization": d.specialty,
                "hospital_name": d.hospital, "verification_status": "approved", "consultation_fee": d.consultation_fee,
                "qualifications": d.qualifications, "experience_years": d.years, "city": d.city,
                "languages": ", ".join(d.languages), "consultation_modes": d.modes, "pmdc_verified": True,
                "pmdc_outcome": "demo", "pmdc_checked_at": checked, "pmdc_checked_by_id": admin_id, "pmdc_note": PMDC_NOTE,
                "home_visits_enabled": d.enabled, "service_radius_km": float(d.radius_km), "base_latitude": d.latitude,
                "base_longitude": d.longitude, "gender": d.gender, "home_visit_fee": d.home_fee, "is_demo": True,
                "pmdc_source": PMDC_SOURCE, "created_at": checked - timedelta(days=1), "updated_at": checked,
            }
        )  # fmt: skip
    profile_ids = _insert(conn, DoctorProfile, profile_rows, returning=True)
    note("doctor_profiles", profile_rows)
    availability = [
        {"doctor_id": doctor_ids[d.index], "weekday": day, "start_time": start, "end_time": end, "slot_minutes": 30}
        for d in data.doctors
        for day, start, end in d.windows
    ]
    _insert(conn, DoctorAvailability, availability)
    note("doctor_availability", availability)
    approvals = []
    for profile_id, profile in zip(profile_ids, profile_rows, strict=True):
        approvals.append(
            {"actor_id": admin_id, "actor_role": "admin", "action": "admin.doctor_approve", "target_type": "doctor_profile",
             "target_id": profile_id, "patient_id": None, "detail": "demo seed: simulated administrator approval",
             "created_at": profile["pmdc_checked_at"] - timedelta(hours=1)}
        )  # fmt: skip
        approvals.append(
            {"actor_id": admin_id, "actor_role": "admin", "action": "admin.pmdc_manual", "target_type": "doctor_profile",
             "target_id": profile_id, "patient_id": None, "detail": "demo seed: simulated PMDC verification, not checked on the register",
             "created_at": profile["pmdc_checked_at"]}
        )  # fmt: skip
    _insert(conn, AuditLog, approvals)
    note("audit_logs", approvals)

    # ---- patients and their records ----
    patient_profiles, measurements, entries, vitals, detailed, meds_meta = [], [], [], [], [], []
    for p in data.patients:
        uid = patient_ids[p.index]
        row = {
            "user_id": uid, "cnic": p.cnic, "date_of_birth": p.dob, "gender": p.gender, "verification_status": "verified",
            "city": p.city, "address": p.address, "blood_group": p.blood_group, "emergency_contact_name": f"{names.NAME_PREFIX}Relative",
            "emergency_contact_phone": p.emergency_phone,
        }  # fmt: skip
        if p.pregnancy:
            status, ago = p.pregnancy
            row |= {"pregnancy_status": status, "pregnancy_status_set_at": as_of - timedelta(days=ago),
                    "pregnancy_status_set_by_role": "patient", "pregnancy_status_set_by_id": uid}  # fmt: skip
        patient_profiles.append(row)
        for m in p.measurements:
            day = (as_of - timedelta(days=m.days_ago)).date()
            measurements.append(
                {"patient_id": uid, "weight_kg": m.weight_kg, "height_cm": m.height_cm, "measured_on": day, "status": "active",
                 "added_by_id": uid, "added_by_role": "patient", "created_at": datetime.combine(day, time(9, 0), tzinfo=as_of.tzinfo)}
            )  # fmt: skip
        for e in p.entries:
            entries.append({"patient_id": uid, "kind": e.kind, "name": e.name, "severity": e.severity, "since": e.since,
                            "status": "active", "added_by_id": uid, "added_by_role": "patient"})  # fmt: skip
        for ago, bp, sugar in p.vitals:
            vitals.append(
                {
                    "user_id": uid,
                    "blood_pressure": bp,
                    "sugar_level": sugar,
                    "created_at": as_of - timedelta(days=ago, hours=3),
                }
            )
        for ago, sys_, dia, hr, spo2, temp, sugar in p.detailed_vitals:
            detailed.append({"patient_id": uid, "blood_pressure_systolic": sys_, "blood_pressure_diastolic": dia, "heart_rate": hr,
                             "spo2": spo2, "temperature": temp, "sugar_level": sugar, "weight": None,
                             "recorded_at": as_of - timedelta(days=ago, hours=2), "created_at": as_of - timedelta(days=ago, hours=2)})  # fmt: skip
        for m in p.medications:
            meds_meta.append((uid, m))
    _insert(conn, PatientProfile, patient_profiles)
    _insert(conn, BodyMeasurement, measurements)
    _insert(conn, PatientHealthEntry, entries)
    _insert(conn, Vitals, vitals)
    _insert(conn, PatientVital, detailed)
    for table, rows in (("patient_profiles", patient_profiles), ("patient_body_measurements", measurements),
                        ("patient_health_entries", entries), ("vitals", vitals), ("patient_vitals", detailed)):  # fmt: skip
        note(table, rows)
    med_rows = []
    for uid, m in meds_meta:
        start = (as_of - timedelta(days=m.start_days_ago)).date()
        end = start + timedelta(days=m.duration_days) if m.duration_days else None
        ended = end is not None and end < as_of.date()
        med_rows.append({"user_id": uid, "name": m.name, "dosage": m.dosage, "instructions": m.instructions, "start_date": start,
                         "end_date": end, "status": "COMPLETED" if ended else "ACTIVE"})  # fmt: skip
    med_ids = _insert(conn, Medication, med_rows, returning=True)
    note("medications", med_rows)
    reminders, reminder_owner = [], []
    rng = random.Random(f"{data.as_of:%Y%m%d}-reminders")
    for (uid, m), med_id in zip(meds_meta, med_ids, strict=True):
        if m.reminder:
            at = (as_of + timedelta(days=1)).replace(hour=8 + rng.randint(0, 3), minute=0, second=0, microsecond=0)
            reminders.append(
                {
                    "medication_id": med_id,
                    "patient_id": uid,
                    "reminder_time": at,
                    "frequency": m.frequency,
                    "status": "UPCOMING",
                }
            )
            reminder_owner.append(uid)
    reminder_ids = _insert(conn, MedicineReminder, reminders, returning=True)
    note("medicine_reminders", reminders)
    logs = []
    for rid, uid, rem in zip(reminder_ids, reminder_owner, reminders, strict=True):
        for k in range(1, 5):
            scheduled = rem["reminder_time"] - timedelta(days=k)
            outcome = rng.choices(("TAKEN", "MISSED", "SKIPPED"), weights=(70, 20, 10))[0]
            logs.append({"reminder_id": rid, "patient_id": uid, "scheduled_for": scheduled, "status": outcome,
                         "taken_at": scheduled + timedelta(minutes=rng.randint(0, 40)) if outcome == "TAKEN" else None})  # fmt: skip
    _insert(conn, ReminderLog, logs)
    note("reminder_logs", logs)

    # ---- appointments, payments, ratings ----
    doctor_name = {d.index: d.full_name for d in data.doctors}
    doctor_specialty = {d.index: d.specialty for d in data.doctors}
    appointment_rows = [
        {"doctor_name": doctor_name[a.doctor_index], "user_id": patient_ids[a.patient_index], "doctor_id": doctor_ids[a.doctor_index],
         "date": a.start, "status": a.status, "payment_status": a.payment_status, "specialty": doctor_specialty[a.doctor_index],
         "reason": a.reason, "duration_minutes": 30, "mode": a.mode, "created_at": a.created_at, "updated_at": a.created_at}
        for a in data.appointments
    ]  # fmt: skip
    appointment_ids = _insert(conn, Appointment, appointment_rows, returning=True)
    note("appointments", appointment_rows)
    payments, reviews = [], []
    for n, (a, appointment_id) in enumerate(zip(data.appointments, appointment_ids, strict=True), start=1):
        if a.payment:
            pay = a.payment
            paid = pay.status != "PENDING"
            payments.append(
                {"user_id": patient_ids[a.patient_index], "appointment_id": appointment_id, "amount": pay.amount, "method": "STRIPE_CARD",
                 "purpose": f"Consultation with {doctor_name[a.doctor_index]}"[:160], "status": pay.status, "reference": f"demo-pay-{n:05d}",
                 "transaction_id": f"pi_demo_{n:05d}" if paid else None, "invoice_number": f"INV-DEMO-{n:05d}" if paid else None,
                 "currency": "pkr", "stripe_session_id": f"cs_demo_{n:05d}", "paid_at": pay.paid_at,
                 "stripe_refund_id": f"re_demo_{n:05d}" if pay.status in ("REFUNDED", "REFUND_PENDING") else None,
                 "refunded_at": pay.refunded_at, "created_at": a.created_at, "updated_at": pay.refunded_at or pay.paid_at or a.created_at}
            )  # fmt: skip
        if a.review:
            reviews.append({"appointment_id": appointment_id, "doctor_id": doctor_ids[a.doctor_index], "patient_id": patient_ids[a.patient_index],
                            "rating": a.review.rating, "comment": a.review.comment, "created_at": a.review.created_at})  # fmt: skip
    _insert(conn, Payment, payments)
    _insert(conn, AppointmentReview, reviews)
    note("payments", payments)
    note("appointment_reviews", reviews)

    # ---- home visits: requests, offers, audit rows, notifications ----
    visit_rows = [
        {"patient_id": patient_ids[h.patient_index], "doctor_id": doctor_ids[h.doctor_index] if h.doctor_index else None,
         "status": h.status, "match_mode": h.mode, "reason": h.reason, "specialty": h.specialty, "contact_phone": h.phone,
         "address_text": h.address_text, "latitude": h.latitude, "longitude": h.longitude, "accuracy_m": h.accuracy_m,
         "location_source": h.location_source, "eta_minutes": h.eta_minutes, "visit_findings": h.findings, "visit_advice": h.advice,
         "visit_follow_up": h.follow_up, "ended_reason": h.ended_reason, "preferred_gender": h.preferred_gender,
         "created_at": h.created_at, "accepted_at": h.accepted_at, "en_route_at": h.en_route_at, "arrived_at": h.arrived_at,
         "completed_at": h.completed_at, "closed_at": h.closed_at, "ended_at": h.ended_at, "updated_at": h.last_moment()}
        for h in data.home_visits
    ]  # fmt: skip
    visit_ids = _insert(conn, HomeVisitRequest, visit_rows, returning=True)
    note("home_visit_requests", visit_rows)
    offers, audit_rows, notes = [], [], []
    for h, vid in zip(data.home_visits, visit_ids, strict=True):
        for o in h.offers:
            offers.append({"request_id": vid, "doctor_id": doctor_ids[o.doctor_index], "position": o.position, "score": o.score,
                           "distance_km": o.distance_km, "outcome": o.outcome, "offered_at": o.offered_at,
                           "expires_at": o.expires_at, "responded_at": o.responded_at})  # fmt: skip
        for e in h.events:
            if e.audit_action:
                actor_id = {"patient": patient_ids.get(e.actor_index), "doctor": doctor_ids.get(e.actor_index)}.get(
                    e.actor
                )
                audit_rows.append({"actor_id": actor_id, "actor_role": e.actor, "action": e.audit_action, "target_type": "home_visit",
                                   "target_id": vid, "patient_id": patient_ids[h.patient_index], "detail": e.detail, "created_at": e.at})  # fmt: skip
            if e.notify:
                audience, index, kind, title, body = e.notify
                owner = patient_ids[index] if audience == "patient" else doctor_ids[index]
                old = e.at < as_of - timedelta(days=1)
                notes.append({"user_id": owner, "kind": kind, "title": title[:180], "body": body, "status": "READ" if old else "UNREAD",
                              "link": PATIENT_LINK if audience == "patient" else DOCTOR_LINK, "read_at": e.at + timedelta(hours=2) if old else None,
                              "dedupe_key": f"hv:{vid}:{e.notify_key}", "created_at": e.at, "updated_at": e.at})  # fmt: skip
    _insert(conn, HomeVisitOffer, offers)
    _insert(conn, AuditLog, audit_rows)
    _insert(conn, Notification, notes)
    note("home_visit_offers", offers)
    note("audit_logs", audit_rows)
    note("notifications", notes)

    # ---- lab reports ----
    report_rows = [
        {"patient_id": patient_ids[r.patient_index], "title": r.title, "original_file_name": r.file_name, "file_url": "",
         "file_type": "txt", "extracted_text": r.text, "formatted_text": r.text, "structured_data_json": structured(r),
         "summary": r.patient_summary, "extracted_entities": [], "rule_warnings": r.validation.get("warnings", []),
         "validation_status": r.validation["status"], "validation_results": r.validation, "clinical_summary_json": {},
         "llm_self_check": {}, "summary_source": "rule_based", "ocr_status": "COMPLETED", "ocr_confidence": None,
         "upload_date": r.uploaded_at, "updated_at": r.uploaded_at}
        for r in data.reports
    ]  # fmt: skip
    # JSON columns take plain lists and dicts; dates inside the validation results are strings already.
    json.dumps(report_rows[0]["structured_data_json"], default=str)
    _insert(conn, PatientReport, report_rows)
    note("patient_reports", report_rows)
    return counts


def table_sizes(conn: Connection) -> dict[str, int]:
    """Bytes (table, TOAST and indexes) of every ordinary table in the public schema."""
    rows = conn.execute(
        text(
            "select c.relname, pg_total_relation_size(c.oid) from pg_class c join pg_namespace n on n.oid = c.relnamespace "
            "where n.nspname = 'public' and c.relkind = 'r'"
        )
    )
    return {name: int(size) for name, size in rows}


def database_size(conn: Connection) -> int:
    return int(conn.execute(text("select pg_database_size(current_database())")).scalar())


def demo_counts(conn: Connection) -> dict[str, int]:
    """Rows that belong to demo users, per table (what `status` prints)."""
    ids = demo_user_ids(conn)
    if not ids:
        return {}
    out: dict[str, int] = {"users": len(ids)}
    owned = {
        "doctor_profiles": ("doctor_profiles", "user_id"), "patient_profiles": ("patient_profiles", "user_id"),
        "doctor_availability": ("doctor_availability", "doctor_id"), "patient_body_measurements": ("patient_body_measurements", "patient_id"),
        "patient_health_entries": ("patient_health_entries", "patient_id"), "vitals": ("vitals", "user_id"),
        "patient_vitals": ("patient_vitals", "patient_id"), "medications": ("medications", "user_id"),
        "medicine_reminders": ("medicine_reminders", "patient_id"), "reminder_logs": ("reminder_logs", "patient_id"),
        "appointments": ("appointments", "user_id"), "payments": ("payments", "user_id"),
        "appointment_reviews": ("appointment_reviews", "patient_id"), "home_visit_requests": ("home_visit_requests", "patient_id"),
        "patient_reports": ("patient_reports", "patient_id"), "notifications": ("notifications", "user_id"),
    }  # fmt: skip
    for key, (table, column) in owned.items():
        out[key] = int(
            conn.execute(text(f"select count(*) from {table} where {column} = any(:ids)"), {"ids": ids}).scalar()
        )
    out["home_visit_offers"] = int(
        conn.execute(
            text(
                "select count(*) from home_visit_offers o join home_visit_requests r on r.id = o.request_id where r.patient_id = any(:ids)"
            ),
            {"ids": ids},
        ).scalar()
    )
    out["audit_logs"] = int(
        conn.execute(
            text("select count(*) from audit_logs where actor_id = any(:ids) or patient_id = any(:ids)"), {"ids": ids}
        ).scalar()
    )
    return out


def clock_now() -> datetime:
    return clock.now().replace(second=0, microsecond=0)
