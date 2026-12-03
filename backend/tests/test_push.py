"""Push notifications: what a lock screen may say, how Expo's answers are read, and the token rules.
No network and no database: Expo's answer is faked, and the conftest keeps pushing switched off."""

from dataclasses import replace
from types import SimpleNamespace

import httpx
import pytest

from config import settings
from services import push

ON = replace(settings, push_enabled=True, expo_access_token="", expo_push_url="https://push.example.test/send")
TOKEN = "ExponentPushToken[abcdefghijklmnopqrstuv]"


@pytest.fixture
def on(monkeypatch):
    monkeypatch.setattr(push, "settings", ON)


def row(kind="appointment_confirmed", id=7):
    return SimpleNamespace(
        id=id, kind=kind, title="Appointment confirmed", body="Sara Ahmed, Mon 12 Oct, 4:30 PM with Dr. Khan"
    )


def answer(status=200, **body):
    return lambda *args, **kwargs: httpx.Response(status, **body)


def test_pushing_is_off_unless_switched_on():
    assert settings.push_enabled is False


@pytest.mark.parametrize(
    "token",
    ["ExponentPushToken[abcdefghijklmnopqrstuv]", "ExpoPushToken[abc_DEF-123456]", "ExponentPushToken[AAAAAAAA]"],
)
def test_expo_tokens_are_accepted(token):
    assert push.is_valid_token(token)


@pytest.mark.parametrize(
    "token",
    [
        "",
        "abc",
        "ExponentPushToken[]",
        "ExponentPushToken[short]",
        "https://evil.example/x",
        "ExponentPushToken[a b c d e f g h]",
        "x" * 400,
    ],
)
def test_anything_else_is_refused(token):
    assert not push.is_valid_token(token)


@pytest.mark.parametrize(
    ("kind", "words"),
    [
        ("appointment_reminder", "appointment"),
        ("review_received", "appointment"),
        ("home_visit_accepted", "home visit"),
        ("payment_received", "payment"),
        ("prescription_added", "health record"),
        ("access_opened", "health record"),
        ("account_password", "notification"),
        ("something_new", "notification"),
    ],
)
def test_the_lock_screen_line_is_generic_and_by_category(kind, words):
    assert words in push.generic_body(kind)


def test_a_message_never_carries_what_the_notification_says():
    message = push.build_message(TOKEN, row())
    shown = f"{message['title']} {message['body']}"  # what the lock screen shows; the data is read by the app only
    for private in ("Sara", "Ahmed", "Khan", "4:30", "12 Oct", "confirmed"):
        assert private not in shown
    assert "Sara" not in str(message)
    assert message["title"] == "Nora MedLink"
    assert message["to"] == TOKEN
    assert message["data"] == {"id": 7, "kind": "appointment_confirmed"}
    assert message["channelId"] == "updates"


def test_nothing_is_sent_for_no_messages(on):
    assert push.send([], post=lambda *a, **k: pytest.fail("called")) == []


def test_each_message_gets_its_own_outcome(on):
    post = answer(
        json={
            "data": [
                {"status": "ok", "id": "x"},
                {"status": "error", "message": "gone", "details": {"error": "DeviceNotRegistered"}},
                {"status": "error", "message": "bad", "details": {"error": "MessageTooBig"}},
            ]
        }
    )
    outcomes = push.send([{"to": TOKEN}] * 3, post=post)
    assert [o.status for o in outcomes] == ["ok", "gone", "failed"]


def test_a_missing_ticket_is_a_failure_not_a_success(on):
    outcomes = push.send([{"to": TOKEN}] * 2, post=answer(json={"data": [{"status": "ok"}]}))
    assert [o.status for o in outcomes] == ["ok", "failed"]


@pytest.mark.parametrize(
    ("status", "expected"), [(429, "retry"), (500, "retry"), (503, "retry"), (400, "failed"), (401, "failed")]
)
def test_a_refused_request_is_retried_only_when_it_may_work_later(on, status, expected):
    assert [o.status for o in push.send([{"to": TOKEN}], post=answer(status))] == [expected]


def test_an_unreachable_service_is_retried(on):
    def down(*args, **kwargs):
        raise httpx.ConnectError("no route")

    assert [o.status for o in push.send([{"to": TOKEN}], post=down)] == ["retry"]


def test_an_answer_that_is_not_json_is_retried(on):
    assert [o.status for o in push.send([{"to": TOKEN}], post=answer(200, content=b"<html>"))] == ["retry"]


def test_the_access_token_is_sent_only_when_there_is_one(monkeypatch):
    seen = {}

    def post(url, **kwargs):
        seen.update(kwargs["headers"])
        return httpx.Response(200, json={"data": [{"status": "ok"}]})

    monkeypatch.setattr(push, "settings", ON)
    push.send([{"to": TOKEN}], post=post)
    assert "Authorization" not in seen
    monkeypatch.setattr(push, "settings", replace(ON, expo_access_token="secret-token"))
    push.send([{"to": TOKEN}], post=post)
    assert seen["Authorization"] == "Bearer secret-token"


def test_delivery_does_nothing_while_switched_off():
    assert push.deliver_due(SimpleNamespace(query=lambda *a: pytest.fail("touched the database"))) == 0
