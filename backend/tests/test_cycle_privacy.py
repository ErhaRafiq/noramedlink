"""Cycle data stays on the server: no outside call, no admin route, neutral push text, doctors get no daily detail."""

import re
from pathlib import Path

from routers import cycle as cycle_router
from schemas import CycleDoctorSummaryOut
from services import cycle_reminders, notifications, push

SERVICES = Path(__file__).resolve().parents[1] / "services"
CYCLE_FILES = ("cycle_rules.py", "cycle_tracker.py", "cycle_reminders.py")
OUTSIDE = ("ai_client", "httpx", "requests", "openai", "gemini", "groq", "anthropic", "medgemma", "email_client")


def test_cycle_code_never_imports_an_ai_or_outside_service():
    for name in CYCLE_FILES:
        text = (SERVICES / name).read_text(encoding="utf-8")
        imported = " ".join(re.findall(r"^(?:from|import)\s+(.+)$", text, flags=re.M)).lower()
        for word in OUTSIDE:
            assert word not in imported, f"{name} imports {word}"
    router_text = (Path(cycle_router.__file__)).read_text(encoding="utf-8")
    assert "ai_client" not in router_text


def test_no_admin_route_for_cycle_data():
    for route in cycle_router.router.routes:
        assert not route.path.startswith("/admin"), route.path


def test_doctor_summary_has_no_daily_detail():
    fields = set(CycleDoctorSummaryOut.model_fields)
    assert fields == {"shared", "paused", "last_period_start", "averages", "warnings", "note"}
    for banned in ("symptoms", "moods", "flow", "notes", "temperature_c", "logs"):
        assert banned not in fields


def test_reminder_and_push_text_is_neutral():
    assert cycle_reminders.BODY == "You have a cycle tracking update."
    assert push.generic_body("cycle_reminder") == "You have a cycle tracking update."
    assert notifications.category_of("cycle_reminder") == "cycle"
    for text in (cycle_reminders.TITLE, cycle_reminders.BODY):
        assert not re.search(r"period|pregnan|fertil|ovulat|late|day", text, flags=re.I)
