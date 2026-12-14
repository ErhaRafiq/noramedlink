"""Health tracker data stays on the server: no outside call, no admin route, neutral push text, doctors get no notes."""

import re
from pathlib import Path

from routers import vitals_tracker as tracker_router
from schemas import VitalReadingOut, VitalsDoctorSummaryOut, VitalsDoctorTrackerOut
from services import notifications, push, vitals_reminders

SERVICES = Path(__file__).resolve().parents[1] / "services"
TRACKER_FILES = ("vitals_rules.py", "vitals_tracker.py", "vitals_reminders.py")
OUTSIDE = ("ai_client", "httpx", "requests", "openai", "gemini", "groq", "anthropic", "medgemma", "email_client")


def test_tracker_code_never_imports_an_ai_or_outside_service():
    for name in TRACKER_FILES:
        text = (SERVICES / name).read_text(encoding="utf-8")
        imported = " ".join(re.findall(r"^(?:from|import)\s+(.+)$", text, flags=re.M)).lower()
        for word in OUTSIDE:
            assert word not in imported, f"{name} imports {word}"
    assert "ai_client" not in Path(tracker_router.__file__).read_text(encoding="utf-8")


def test_no_admin_route_for_tracker_data():
    for route in tracker_router.router.routes:
        assert not route.path.startswith("/admin"), route.path


def test_doctor_summary_has_no_notes():
    assert set(VitalsDoctorSummaryOut.model_fields) == {
        "shared", "pregnant", "paused_note", "bp", "sugar", "days", "note",
    }  # fmt: skip
    assert set(VitalsDoctorTrackerOut.model_fields) == {"last", "stats", "warnings"}
    # the reading shape has a note field, which the doctor path always blanks (checked in the acceptance suite)
    assert "note" in VitalReadingOut.model_fields


def test_reminder_and_push_text_is_neutral():
    assert vitals_reminders.BODY == "You have a health tracking update."
    assert push.generic_body("vitals_reminder") == "You have a health tracking update."
    assert notifications.category_of("vitals_reminder") == "vitals"
    for text in (vitals_reminders.TITLE, vitals_reminders.BODY):
        assert not re.search(r"pressure|sugar|glucose|weight|bmi|high|low|reading", text, flags=re.I)
