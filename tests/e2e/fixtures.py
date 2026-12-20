"""Test users for the Playwright integration tests (tests/e2e).

    backend\\venv\\Scripts\\python.exe tests\\e2e\\fixtures.py setup <out.json>
    backend\\venv\\Scripts\\python.exe tests\\e2e\\fixtures.py cleanup

Reuses tests/acceptance_test.py: the same localhost-only database guard, the same
"phase0-test-" users, and the same cleanup (only those users, their rows and upload
folders). Do not run the two suites at the same time: each cleans up the other's users.

`setup` writes the users (email, password, id, token) to <out.json> under test-results/,
which git ignores. It also records whether OCR or AI keys are set (true/false only), so
tests that would call those paid services can skip themselves.
"""

from __future__ import annotations

import json
import os
import time
import secrets
import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# acceptance_test puts backend/ on sys.path and loads the .env files, so it comes first.
import acceptance_test as base
from sqlalchemy import text

from auth import hash_password
from config import settings

PASSWORD = os.environ.get("E2E_PASSWORD") or f"E2e-{secrets.token_hex(8)}"  # E2E_PASSWORD: a known password, to sign in by hand
RUN = base.run_id


def make_user(key: str, role: str, **options) -> dict:
    """A test user who can sign in through the UI: real password hash and an @example.com email."""
    user_id = base.create_user(f"e2e-{key}", role, **options)
    email = f"{base.TEST_PREFIX}e2e-{key}-{RUN}@example.com"
    full_name = f"{base.TEST_PREFIX}e2e {key} {RUN}"
    with base.engine.begin() as conn:
        conn.execute(
            text(
                "update users set email = :email, full_name = :name, hashed_password = :pw, phone = :phone where id = :id"
            ),
            {
                "email": email,
                "name": full_name,
                "pw": hash_password(PASSWORD),
                "phone": f"0300 {user_id:07d}",
                "id": user_id,
            },
        )
    return {
        "id": user_id,
        "email": email,
        "fullName": full_name,
        "role": role.lower(),
        "token": base.token_for(user_id, exp=int(time.time()) + 8 * 3600),  # outlasts the run; real sign-ins get 15 minutes + a refresh token
    }


def create_attention_record(user_id: int) -> int:
    """A report with an urgent alert, a caution and a mentioned condition (synthetic, fixed values),
    for the report page's "needs attention" panel."""
    warnings = [
        {"code": "KIDNEY_RISK_EGFR", "severity": "HIGH_RISK", "message": "eGFR 25 is under 30.",
         "patient_message": "Your kidney filtering rate (eGFR) reading of 25 is below the range the app checks "
                            "against. This needs prompt attention from a doctor."},
        {"code": "HIGH_GLUCOSE", "severity": "CAUTION", "message": "Random Blood Sugar 230 is over 199.",
         "patient_message": "Your blood sugar at any time of day (Random Blood Sugar) reading of 230 mg/dL is "
                            "above the range the app checks against. Please show this to your doctor."},
    ]  # fmt: skip
    structured = {
        "clinical_entities": [
            {
                "type": "condition",
                "name": "diabetes mellitus",
                "negated": False,
                "chronic": True,
                "method": "knowledge base",
            }
        ]
    }
    with base.engine.begin() as conn:
        return conn.execute(
            text(
                """
                insert into patient_reports (patient_id, title, original_file_name, file_url, file_type,
                                             extracted_text, formatted_text, structured_data_json, summary,
                                             extracted_entities, rule_warnings, validation_status,
                                             validation_results, clinical_summary_json, llm_self_check,
                                             summary_source, ocr_status)
                values (:uid, :title, 'phase0-test.png', '', 'png', :text, :text, :structured, 'Advisory summary',
                        '[]', :warnings, 'HIGH_RISK', '{}', '{}', '{}', 'rule_based', 'COMPLETED')
                returning id
                """
            ),
            {
                "uid": user_id,
                "title": f"{base.TEST_PREFIX}e2e attention panel {RUN}",
                "text": "K/C/O DM. eGFR 25 mL/min. Random Blood Sugar 230 mg/dL.",
                "structured": json.dumps(structured),
                "warnings": json.dumps(warnings),
            },
        ).scalar_one()


def setup(out_file: Path) -> None:
    base.assert_local_databases()
    base.cleanup_test_users()  # leftovers from an interrupted run
    users = {
        "patient": make_user("patient", "PATIENT"),
        "patientEmpty": make_user("patient-empty", "PATIENT"),
        # Own accounts for the account-management tests: they change the password and switch the account off.
        "accountPassword": make_user("account-password", "PATIENT"),
        "accountClose": make_user("account-close", "PATIENT"),
        "doctor": make_user("doctor", "DOCTOR"),
        # Already has the patient's access grant, for the clinical summary tests.
        "doctorWithAccess": make_user("doctor-with-access", "DOCTOR"),
        "doctorPendingA": make_user(
            "doctor-pending-a", "DOCTOR", doctor_status="pending"
        ),
        "doctorPendingB": make_user(
            "doctor-pending-b", "DOCTOR", doctor_status="pending"
        ),
        # Never reviewed by a test, so it stays pending (admin.spec approves A and rejects B).
        "doctorUnreviewed": make_user(
            "doctor-unreviewed", "DOCTOR", doctor_status="pending"
        ),
        "admin": make_user("admin", "ADMIN"),
        # Home visits (Module 6): a General Physician who takes home visits near F-10, and patients whose
        # visits the tests start and end themselves.
        "doctorHomeVisit": make_user("doctor-home-visit", "DOCTOR"),
        "patientHomeA": make_user("patient-home-a", "PATIENT"),
        "patientHomeB": make_user("patient-home-b", "PATIENT"),
        "patientHomeC": make_user("patient-home-c", "PATIENT"),
        "patientHomeD": make_user("patient-home-d", "PATIENT"),
        "patientHomeE": make_user("patient-home-e", "PATIENT"),
        "patientHomeF": make_user("patient-home-f", "PATIENT"),
        # A doctor who has not set up home visits yet: the settings form and the empty card.
        "doctorHomeSetup": make_user("doctor-home-setup", "DOCTOR"),
        # An approved doctor whose weekly hours and clinic location the tests set up through the profile page.
        "doctorHours": make_user("doctor-hours", "DOCTOR"),
        # A female patient for the cycle tracking tests (the other patients have no sex recorded, so no cycle tracking).
        "cycleWoman": make_user("cycle-woman", "PATIENT"),
        "cycleWomanPhone": make_user("cycle-woman-phone", "PATIENT"),
        # Adult patients for the health tracker tests (an age is needed for the BMI wording).
        "vitalsPatient": make_user("vitals-patient", "PATIENT"),
        "vitalsPatientPhone": make_user("vitals-patient-phone", "PATIENT"),
    }
    with base.engine.begin() as conn:
        for key in ("cycleWoman", "cycleWomanPhone"):
            conn.execute(text("update patient_profiles set gender = 'female' where user_id = :u"), {"u": users[key]["id"]})
        for key in ("vitalsPatient", "vitalsPatientPhone"):
            conn.execute(text("update patient_profiles set date_of_birth = '1990-01-01' where user_id = :u"), {"u": users[key]["id"]})
    base.hv_setup_doctor(users["doctorHomeVisit"]["id"], base.HV_HOME)
    with base.engine.begin() as conn:  # a female demo doctor with a home-visit fee and the (simulated) PMDC badge
        conn.execute(
            text(
                "update doctor_profiles set gender = 'female', home_visit_fee = 2400, is_demo = true, pmdc_verified = true, "
                "pmdc_outcome = 'demo', pmdc_source = 'demo seed', pmdc_checked_at = now() where user_id = :u"
            ),
            {"u": users["doctorHomeVisit"]["id"]},
        )
    report_id = base.create_record(
        users["patient"]["id"], f"{base.TEST_PREFIX}e2e blood panel {RUN}"
    )
    attention_report_id = create_attention_record(users["patient"]["id"])
    base.create_grant(
        users["doctorWithAccess"]["id"],
        users["patient"]["id"],
        expires_in=timedelta(hours=3),
    )
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(
        json.dumps(
            {
                "run": RUN,
                "password": PASSWORD,
                "users": users,
                "reportId": report_id,
                "attentionReportId": attention_report_id,
                "stripeKeySet": bool(settings.stripe_secret_key),
                "aiKeySet": bool(settings.ai_api_key),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"e2e fixtures: {len(users)} phase0-test- users and 2 reports created.")


def main() -> int:
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "setup" and len(sys.argv) == 3:
        setup(Path(sys.argv[2]))
        return 0
    if command == "cleanup":
        base.assert_local_databases()
        base.cleanup_test_users()
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
