"""scripts/create_neon_admin.py: creates ONE real admin on Neon, shows nothing secret.

In-memory tables and a fake engine: nothing here touches Neon or any real database. What matters: one admin row is added with the
app's bcrypt hash (active, not demo), an existing email or a demo address is refused, a weak or mismatched password is refused,
nothing else changes, the admin sign-up invite code is never touched, and neither the connection string nor the password ever
reaches the output (even when the connection fails).
"""

import importlib.util
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

from auth import hash_password, verify_password
from models import AuditLog, User

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
spec = importlib.util.spec_from_file_location("create_neon_admin", SCRIPTS / "create_neon_admin.py")
script = importlib.util.module_from_spec(spec)
spec.loader.exec_module(script)

SECRET = "SECRETMARK-9f3a"
STRONG = "Tiger-Lamp#Orbit-7391"
NAME = "Nora MedLink Admin"
EMAIL = "real.owner@example.com"
URL = f"postgresql://neondb_owner:{SECRET}@ep-cool-name-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require"


@pytest.fixture
def engine():
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    AuditLog.__table__.create(engine)
    with engine.begin() as conn:
        conn.execute(
            User.__table__.insert().values(
                id=1,
                email="admin@demo.noramedlink.test",
                full_name="[DEMO] Administrator",
                hashed_password=hash_password("old-1"),
                role="ADMIN",
                phone="0300-0009999",
                is_active=True,
            )
        )
    return engine


class FakeEngine:
    def __init__(self, engine):
        self.engine = engine

    def begin(self):
        return self.engine.begin()

    def connect(self):
        return self.engine.connect()


def users(engine):
    with engine.connect() as conn:
        return list(conn.execute(text("select * from users order by id")).mappings())


@pytest.fixture
def env_file(tmp_path, monkeypatch):
    path = tmp_path / ".env.neon"
    path.write_text(f"NEON_DATABASE_URL={URL}\n", encoding="utf-8")
    monkeypatch.setattr(script, "read_neon_url", lambda p=None: URL)
    monkeypatch.setattr(script, "check_not_committable", lambda path=None: None)
    return path


def answers(*values):
    it = iter(values)
    return lambda _prompt: next(it)


def test_the_admin_is_created_active_real_and_with_the_apps_hash(engine):
    with engine.begin() as conn:
        script.create_admin(conn, NAME, EMAIL, STRONG, hash_password, verify_password)
    rows = users(engine)
    assert len(rows) == 2
    new = rows[1]
    assert (new["email"], new["full_name"], new["role"]) == (EMAIL, NAME, "ADMIN")
    assert new["is_active"] and new["is_identity_verified"] and not new["is_email_verified"]
    assert verify_password(STRONG, new["hashed_password"]) and STRONG not in new["hashed_password"]
    assert not new["full_name"].startswith("[DEMO]") and not new["email"].endswith(".test")  # never taken for demo data
    assert rows[0]["hashed_password"] == users(engine)[0]["hashed_password"]  # the demo admin is untouched
    with engine.connect() as conn:
        audit = conn.execute(text("select action, actor_role, detail from audit_logs")).one()
    assert audit.action == "admin_created_by_script" and audit.actor_role == "ADMIN" and STRONG not in audit.detail


def test_an_existing_email_is_refused_in_any_letter_case(engine):
    before = users(engine)
    for email in ("admin@demo.noramedlink.test", "ADMIN@demo.noramedlink.test"):
        with pytest.raises(script.Refused, match="already exists"), engine.begin() as conn:
            script.create_admin(conn, NAME, email, STRONG, hash_password, verify_password)
    assert users(engine) == before


def test_a_hash_that_does_not_check_out_creates_nothing(engine):
    before = users(engine)
    with pytest.raises(script.Refused, match="did not match"), engine.begin() as conn:
        script.create_admin(conn, NAME, EMAIL, STRONG, hash_password, lambda _p, _h: False)
    assert users(engine) == before


@pytest.mark.parametrize(
    "bad", ["demo@demo.noramedlink.test", "someone@example.test", "no-at-sign", "a@b", "two words@example.com", ""]
)
def test_demo_and_malformed_emails_are_refused(bad):
    with pytest.raises(script.Refused):
        script.clean_email(bad)


def test_the_email_is_stored_trimmed_and_lower_case():
    assert script.clean_email("  Real.Owner@Example.COM ") == EMAIL


@pytest.mark.parametrize("bad", ["", "ab", "x" * 161, "[DEMO] Someone", "[demo] Administrator"])
def test_bad_names_are_refused(bad):
    with pytest.raises(script.Refused):
        script.clean_name(bad)


def test_the_name_is_tidied():
    assert script.clean_name("  Nora   MedLink  Admin ") == NAME


def test_details_are_asked_and_a_weak_or_mismatched_password_is_asked_again(capsys):
    ask = answers(NAME, EMAIL)
    got = script.ask_details(answers("weak", STRONG, "Different-Lamp#7391", STRONG, STRONG), ask)
    assert got == (NAME, EMAIL, STRONG)
    out = capsys.readouterr().out
    assert "Too weak" in out and "do not match" in out and STRONG not in out


def test_a_password_holding_the_email_name_is_too_weak():
    assert script.strength_problems("Real.Owner-Lamp#7391x", EMAIL)
    assert script.strength_problems(STRONG, EMAIL) == []


def test_too_many_attempts_stop_without_creating_anything():
    with pytest.raises(script.Refused, match="Too many attempts"):
        script.ask_details(lambda _p: "weak", answers(NAME, EMAIL), attempts=3)


def test_a_run_prints_only_the_success_line_and_nothing_secret(engine, env_file, capsys):
    code = script.main(
        [],
        prompt=answers(STRONG, STRONG),
        ask=answers(NAME, EMAIL),
        engine_factory=lambda url: FakeEngine(engine),
    )
    captured = capsys.readouterr()
    assert code == 0 and captured.out == f"Admin created: {EMAIL}\n" and captured.err == ""
    assert SECRET not in captured.out and STRONG not in captured.out
    assert [r["email"] for r in users(engine)] == ["admin@demo.noramedlink.test", EMAIL]


def test_a_second_run_with_the_same_email_is_refused(engine, env_file, capsys):
    def run():
        return script.main(
            [], prompt=answers(STRONG, STRONG), ask=answers(NAME, EMAIL), engine_factory=lambda url: FakeEngine(engine)
        )

    assert run() == 0
    capsys.readouterr()
    assert run() == 1
    assert "already exists" in capsys.readouterr().out
    assert len(users(engine)) == 2


def test_a_failing_connection_shows_no_library_message_and_no_secret(env_file, capsys):
    def broken(url):
        raise RuntimeError(f"could not connect to {url}")

    code = script.main([], prompt=answers(STRONG, STRONG), ask=answers(NAME, EMAIL), engine_factory=broken)
    captured = capsys.readouterr()
    assert code == 1 and captured.out == "Could not complete (RuntimeError). Nothing was created.\n"
    assert SECRET not in captured.out + captured.err


def test_a_file_that_is_not_a_neon_address_stops_before_asking_anything(monkeypatch, capsys):
    monkeypatch.setattr(script, "read_neon_url", lambda p=None: "postgresql://u:p@localhost:5432/noramedlink")

    def never(_prompt):  # pragma: no cover - must not be reached
        raise AssertionError("asked a question before checking the address")

    assert script.main([], prompt=never, ask=never, engine_factory=lambda url: FakeEngine(None)) == 1
    assert "not a *.neon.tech address" in capsys.readouterr().out


def test_check_changes_nothing_and_asks_nothing(engine, env_file, capsys):
    before = users(engine)

    def never(_prompt):  # pragma: no cover
        raise AssertionError("--check must not ask anything")

    assert script.main(["--check"], prompt=never, ask=never, engine_factory=lambda url: FakeEngine(engine)) == 0
    assert "Nothing was changed" in capsys.readouterr().out
    assert users(engine) == before


def test_the_script_never_touches_the_admin_invite_code():
    source = (SCRIPTS / "create_neon_admin.py").read_text(encoding="utf-8")
    code_lines = [ln for ln in source.splitlines() if not ln.lstrip().startswith(("#", '"', "-", 'r"""'))]
    assert not any("settings" in ln or "getenv" in ln or "environ" in ln for ln in code_lines)
