"""scripts/reset_neon_admin_password.py: resets ONE account's password on Neon, shows nothing secret.

In-memory tables and a fake engine: nothing here touches Neon or any real database. What matters: only that one admin account
changes, the app's own bcrypt checks the new hash, that account's sessions end, a weak or mismatched password is refused, and
neither the connection string nor the password ever reaches the output (even when the connection fails).
"""

import importlib.util
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

from auth import hash_password, verify_password
from models import RefreshToken, User

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "reset_neon_admin_password.py"
spec = importlib.util.spec_from_file_location("reset_neon_admin_password", SCRIPT)
script = importlib.util.module_from_spec(spec)
spec.loader.exec_module(script)

SECRET = "SECRETMARK-9f3a"
STRONG = "Tiger-Lamp#Orbit-7391"
URL = f"postgresql://neondb_owner:{SECRET}@ep-cool-name-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require"


@pytest.mark.parametrize(
    "weak",
    [
        "short1!A",
        "alllowercase-but-long-1!",
        "ALLUPPERCASE-BUT-LONG-1!",
        "NoDigitsHere-Long!!",
        "NoSymbolsHere12345Ab",
        "Password-Long-123!",
        "Admin-Strong-Pass-7391!",
        "Xx11-Xx11-Xx11-Xx11!!",
        "Abcd-Efgh-1234-Zz!!",
    ],
)
def test_weak_passwords_are_refused(weak):
    assert script.strength_problems(weak)


def test_a_strong_password_is_accepted():
    assert script.strength_problems(STRONG) == []
    assert script.strength_problems("vX9!kQ2#mL8$rT5%") == []


def test_only_neon_hosts_are_accepted():
    script.check_host(URL)
    for bad in (
        "postgresql://u:p@localhost:5432/db",
        "postgresql://u:p@db.example.com/db",
        "postgresql://u:p@neon.tech.evil.com/db",
    ):
        with pytest.raises(script.Refused, match=r"not a \*\.neon\.tech"):
            script.check_host(bad)


def test_a_missing_file_says_how_to_create_it_safely(tmp_path):
    with pytest.raises(script.Refused) as why:
        script.read_neon_url(tmp_path / ".env.neon")
    assert (
        "notepad .env.neon" in str(why.value)
        and "git check-ignore" in str(why.value)
        and "Pooled connection" in str(why.value)
    )


def test_the_string_is_read_from_the_file_and_quotes_are_dropped(tmp_path):
    path = tmp_path / ".env.neon"
    path.write_text(f'NEON_DATABASE_URL="{URL}"\n', encoding="utf-8")
    assert script.read_neon_url(path) == URL
    path.write_text("OTHER=1\n", encoding="utf-8")
    with pytest.raises(script.Refused, match="empty or missing"):
        script.read_neon_url(path)


def test_the_password_is_asked_twice_and_a_weak_or_mismatched_one_is_asked_again(capsys):
    answers = iter(["weak", STRONG, "Different-Lamp#7391", STRONG, STRONG])
    assert script.ask_password(lambda _prompt: next(answers)) == STRONG
    out = capsys.readouterr().out
    assert "Too weak" in out and "do not match" in out and STRONG not in out


def test_too_many_attempts_stop_without_a_password():
    with pytest.raises(script.Refused, match="Too many attempts"):
        script.ask_password(lambda _prompt: "weak", attempts=3)


@pytest.fixture
def engine():
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    RefreshToken.__table__.create(engine)
    soon = datetime.now(UTC) + timedelta(days=3)
    with engine.begin() as conn:
        for number, (email, role) in enumerate(
            [(script.ADMIN_EMAIL, "ADMIN"), ("other.admin@example.com", "ADMIN"), ("patient@example.com", "PATIENT")],
            start=1,
        ):
            conn.execute(
                User.__table__.insert().values(
                    id=number,
                    email=email,
                    full_name=email,
                    hashed_password=hash_password(f"old-{number}"),
                    role=role,
                    phone="0",
                    is_active=True,
                )
            )
            conn.execute(
                RefreshToken.__table__.insert().values(
                    user_id=number, family_id=f"f{number}", token_hash=f"t{number}", expires_at=soon
                )
            )
    return engine


class FakeEngine:
    """Stands in for the Neon engine: the same in-memory database for every connection."""

    def __init__(self, engine):
        self.engine = engine

    def begin(self):
        return self.engine.begin()

    def connect(self):
        return self.engine.connect()


def rows(engine):
    with engine.connect() as conn:
        users = {r.email: r.hashed_password for r in conn.execute(text("select email, hashed_password from users"))}
        revoked = {
            r.user_id: r.revoked_at for r in conn.execute(text("select user_id, revoked_at from refresh_tokens"))
        }
    return users, revoked


def test_only_the_one_admin_account_changes_and_its_sessions_end(engine):
    before, _ = rows(engine)
    with engine.begin() as conn:
        script.update_password(conn, script.ADMIN_EMAIL, STRONG, hash_password, verify_password)
    after, revoked = rows(engine)
    assert (
        verify_password(STRONG, after[script.ADMIN_EMAIL]) and after[script.ADMIN_EMAIL] != before[script.ADMIN_EMAIL]
    )
    assert after["other.admin@example.com"] == before["other.admin@example.com"]  # nobody else changed
    assert after["patient@example.com"] == before["patient@example.com"]
    assert revoked[1] is not None and revoked[2] is None and revoked[3] is None  # only that account's sessions ended


def test_a_missing_or_non_admin_account_changes_nothing(engine):
    before, revoked_before = rows(engine)
    for email in ("nobody@example.com", "patient@example.com"):
        with pytest.raises(script.Refused, match="exactly one admin account"), engine.begin() as conn:
            script.update_password(conn, email, STRONG, hash_password, verify_password)
    assert rows(engine) == (before, revoked_before)


def test_a_hash_that_does_not_check_out_rolls_everything_back(engine):
    before, revoked_before = rows(engine)
    with pytest.raises(script.Refused, match="did not match"), engine.begin() as conn:
        script.update_password(conn, script.ADMIN_EMAIL, STRONG, hash_password, lambda _p, _h: False)
    assert rows(engine) == (before, revoked_before)


@pytest.fixture
def env_file(tmp_path, monkeypatch):
    path = tmp_path / ".env.neon"
    path.write_text(f"NEON_DATABASE_URL={URL}\n", encoding="utf-8")
    monkeypatch.setattr(script, "ENV_FILE", path)
    monkeypatch.setattr(script, "check_not_committable", lambda path=None: None)
    return path


def test_a_run_prints_only_the_success_line_and_nothing_secret(engine, env_file, capsys):
    answers = iter([STRONG, STRONG])
    code = script.main([], prompt=lambda _prompt: next(answers), engine_factory=lambda url: FakeEngine(engine))
    captured = capsys.readouterr()
    assert code == 0 and captured.out == "Password updated for admin@demo.noramedlink.test\n" and captured.err == ""
    assert SECRET not in captured.out + captured.err and STRONG not in captured.out + captured.err
    users, _ = rows(engine)
    assert verify_password(STRONG, users[script.ADMIN_EMAIL])


def test_a_failing_connection_shows_no_library_message_and_no_secret(env_file, capsys):
    def broken(url):
        raise RuntimeError(f"could not connect to {url}")

    answers = iter([STRONG, STRONG])
    code = script.main([], prompt=lambda _prompt: next(answers), engine_factory=broken)
    captured = capsys.readouterr()
    assert code == 1 and captured.out == "Could not complete (RuntimeError). Nothing was changed.\n"
    assert SECRET not in captured.out + captured.err


def test_a_file_that_is_not_a_neon_address_stops_before_asking_for_a_password(env_file, capsys):
    env_file.write_text("NEON_DATABASE_URL=postgresql://u:p@localhost:5432/noramedlink\n", encoding="utf-8")

    def never(_prompt):  # pragma: no cover - must not be reached
        raise AssertionError("asked for a password before checking the address")

    assert script.main([], prompt=never, engine_factory=lambda url: FakeEngine(None)) == 1
    assert "not a *.neon.tech address" in capsys.readouterr().out


def test_check_changes_nothing_and_needs_no_password(engine, env_file, capsys):
    before = rows(engine)

    def never(_prompt):  # pragma: no cover
        raise AssertionError("--check must not ask for a password")

    assert script.main(["--check"], prompt=never, engine_factory=lambda url: FakeEngine(engine)) == 0
    assert "the admin account admin@demo.noramedlink.test exists" in capsys.readouterr().out
    assert rows(engine) == before


def test_a_file_git_would_commit_is_refused(tmp_path, monkeypatch):
    monkeypatch.setattr(script, "ENV_FILE", tmp_path / ".env.neon")
    (tmp_path / ".env.neon").write_text("x", encoding="utf-8")

    class NotIgnored:
        returncode = 1

    monkeypatch.setattr(script.subprocess, "run", lambda *a, **k: NotIgnored())
    with pytest.raises(script.Refused, match="not ignored by git"):
        script.check_not_committable()
