r"""Resets the password of the LIVE demo admin account, admin@demo.noramedlink.test, on Neon. Run it yourself, in your own terminal:

    backend\venv\Scripts\python.exe scripts\reset_neon_admin_password.py            reset the password
    backend\venv\Scripts\python.exe scripts\reset_neon_admin_password.py --check    only check the connection and the account (changes nothing)

What it does:
  - reads NEON_DATABASE_URL from .env.neon in the project root (never printed); the host must be a *.neon.tech host, and the file
    must be ignored by git (it refuses a file git would commit);
  - asks for the new password twice with a hidden prompt (nothing is shown or stored) and refuses a weak one;
  - hashes it with the app's own bcrypt (backend/auth.hash_password), updates ONLY that one account (it must exist and be an admin)
    and ends that account's open sessions, in one transaction; it re-checks the stored hash against the password before committing;
  - prints only:  Password updated for admin@demo.noramedlink.test

Create .env.neon once, without pasting the string anywhere else: open Notepad on it (notepad .env.neon in the project folder), type one
line, NEON_DATABASE_URL=<the string>, and save. In the Neon console: your project, Connect, the production branch, the neondb_owner
role, untick "Pooled connection" (the direct string, the host has no -pooler), copy it.
"""

from __future__ import annotations

import argparse
import getpass
import re
import subprocess
import sys
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

ADMIN_EMAIL = "admin@demo.noramedlink.test"
ENV_FILE = ROOT / ".env.neon"
MIN_LENGTH = 14
COMMON = (
    "password",
    "passw0rd",
    "qwerty",
    "letmein",
    "welcome",
    "123456",
    "abcdef",
    "iloveyou",
    "admin",
    "nora",
    "medlink",
    "neon",
)
HOW_TO_CREATE = (
    "File .env.neon was not found in the project folder.\n"
    "Create it once (do not paste the string anywhere else): in the project folder run  notepad .env.neon  and type one line,\n"
    "    NEON_DATABASE_URL=<the direct connection string>\n"
    "then save. Neon console: your project > Connect > the production branch > role neondb_owner > untick 'Pooled connection'\n"
    "(the host must not contain -pooler) > copy. The file is ignored by git (.env* in .gitignore); check with  git check-ignore -v .env.neon"
)


class Refused(Exception):
    """A reason to stop that is safe to show (it never holds the connection string or a password)."""


def strength_problems(password: str, email: str = ADMIN_EMAIL) -> list[str]:
    """What is wrong with a password (empty list: it is strong enough)."""
    problems = []
    if len(password) < MIN_LENGTH:
        problems.append(f"at least {MIN_LENGTH} characters")
    if not re.search(r"[a-z]", password):
        problems.append("a lower-case letter")
    if not re.search(r"[A-Z]", password):
        problems.append("an upper-case letter")
    if not re.search(r"\d", password):
        problems.append("a digit")
    if not re.search(r"[^A-Za-z0-9]", password):
        problems.append("a symbol (for example ! ? # % _ -)")
    lowered = password.lower()
    if any(word in lowered for word in COMMON) or email.split("@")[0].lower() in lowered:
        problems.append("no common word, no 'admin', 'nora' or 'medlink'")
    if len(set(password)) < 8:
        problems.append("at least 8 different characters")
    if re.search(r"(.)\1{3,}", password) or any(run in lowered for run in ("abcd", "1234", "4321", "qwer")):
        problems.append("no long repeats or simple runs (aaaa, 1234)")
    return problems


def read_neon_url(path: Path | None = None) -> str:
    path = path or ENV_FILE
    if not path.exists():
        raise Refused(HOW_TO_CREATE)
    from dotenv import dotenv_values

    url = (dotenv_values(path).get("NEON_DATABASE_URL") or "").strip().strip('"').strip("'")
    if not url:
        raise Refused("NEON_DATABASE_URL is empty or missing in .env.neon (one line: NEON_DATABASE_URL=<the string>).")
    return url


def check_host(url: str) -> None:
    from sqlalchemy.engine import make_url

    host = (make_url(url).host or "").lower()
    if not host.endswith(".neon.tech"):
        raise Refused("NEON_DATABASE_URL in .env.neon is not a *.neon.tech address, so nothing was done.")


def check_not_committable(path: Path | None = None) -> None:
    """The file with the string in it must be one git ignores. (Skipped when git is not available.)"""
    path = path or ENV_FILE
    try:
        result = subprocess.run(["git", "check-ignore", "-q", str(path)], cwd=ROOT, capture_output=True, check=False)
    except OSError:
        return
    if result.returncode == 1:
        raise Refused(".env.neon is not ignored by git. Add .env.neon to .gitignore before using it.")


def ask_password(prompt: Callable[[str], str] = getpass.getpass, attempts: int = 5, email: str = ADMIN_EMAIL) -> str:
    """The new password, asked twice with a hidden prompt, until it matches and is strong."""
    for _ in range(attempts):
        first = prompt("New password for the live admin: ")
        problems = strength_problems(first, email)
        if problems:
            print("Too weak. It needs: " + "; ".join(problems) + ".")
            continue
        if prompt("Type it again: ") != first:
            print("The two entries do not match. Try again.")
            continue
        return first
    raise Refused("Too many attempts. Nothing was changed.")


def update_password(conn, email: str, password: str, hash_fn, verify_fn) -> None:
    """Set the hash of this one admin account and end its open sessions; roll back (by raising) if anything is off."""
    from sqlalchemy import text

    new_hash = hash_fn(password)
    changed = conn.execute(
        text("update users set hashed_password = :hash where email = :email and upper(role) = 'ADMIN'"),
        {"hash": new_hash, "email": email},
    ).rowcount
    if changed != 1:
        raise Refused(f"Expected exactly one admin account {email}, found {changed}. Nothing was changed.")
    stored = conn.execute(text("select hashed_password from users where email = :email"), {"email": email}).scalar()
    if not verify_fn(password, stored):
        raise Refused("The stored hash did not match the new password. Nothing was changed.")
    conn.execute(
        text(
            "update refresh_tokens set revoked_at = :now "
            "where revoked_at is null and user_id = (select id from users where email = :email)"
        ),
        {"now": datetime.now(UTC), "email": email},
    )


def check_account(conn, email: str) -> None:
    from sqlalchemy import text

    found = conn.execute(
        text("select count(*) from users where email = :email and upper(role) = 'ADMIN'"), {"email": email}
    ).scalar()
    if found != 1:
        raise Refused(f"The admin account {email} was not found on that database.")


def main(argv: list[str] | None = None, *, prompt: Callable[[str], str] = getpass.getpass, engine_factory=None) -> int:
    parser = argparse.ArgumentParser(description="Reset the live demo admin password on Neon.")
    parser.add_argument(
        "--check", action="store_true", help="only check the connection and the account; change nothing"
    )
    args = parser.parse_args(argv)
    try:
        from sqlalchemy import create_engine

        engine_factory = engine_factory or create_engine
        url = read_neon_url()
        check_host(url)
        check_not_committable()
        if args.check:
            with engine_factory(url).connect() as conn:
                check_account(conn, ADMIN_EMAIL)
            print(f"Connected; the admin account {ADMIN_EMAIL} exists. Nothing was changed.")
            return 0
        from auth import hash_password, verify_password

        password = ask_password(prompt)
        with engine_factory(url).begin() as conn:  # one transaction: all of it or none of it
            update_password(conn, ADMIN_EMAIL, password, hash_password, verify_password)
        print(f"Password updated for {ADMIN_EMAIL}")
        return 0
    except Refused as why:
        print(str(why))
        return 1
    except (KeyboardInterrupt, EOFError):
        print("Cancelled. Nothing was changed.")
        return 1
    except Exception as exc:  # never show a library message: it can hold the connection string
        print(f"Could not complete ({type(exc).__name__}). Nothing was changed.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
