r"""Creates ONE real, permanent admin account on the LIVE database (Neon). Run it yourself, in your own terminal:

    backend\venv\Scripts\python.exe scripts\create_neon_admin.py            create the admin
    backend\venv\Scripts\python.exe scripts\create_neon_admin.py --check    only check the connection (changes nothing)

What it does:
  - reads NEON_DATABASE_URL from .env.neon in the project root (never printed); the host must be a *.neon.tech host, and the file
    must be ignored by git (the same rules as scripts/reset_neon_admin_password.py);
  - asks for the full name and the email, then the password twice with a hidden prompt (same strength rules as the reset script);
  - refuses an email that already exists, and a demo address (@demo.noramedlink.test or any .test address), so the account can
    never be taken for demo data and `demo_dataset.py remove` can never delete it;
  - hashes the password with the app's own bcrypt, adds one user with role ADMIN, active, identity-verified, and writes an audit row
    when the audit table exists; everything in one transaction;
  - prints only:  Admin created: <email>
  - admin sign-up on the website stays closed: this script does not read or change ADMIN_INVITE_CODE (keep it empty on the server).

The email address is marked "not confirmed" (like any new account); sign in, and confirm it from the link in /profile when you want to.
"""

from __future__ import annotations

import argparse
import getpass
import re
import sys
from collections.abc import Callable
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from reset_neon_admin_password import (  # noqa: E402  (shared rules: one place for the strength check and the file checks)
    Refused,
    check_host,
    check_not_committable,
    read_neon_url,
    strength_problems,
)

EMAIL_FORM = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s.]+$")
DEMO_DOMAIN = "demo.noramedlink.test"


def clean_email(raw: str) -> str:
    """The email in the form the app stores (trimmed, lower case), or Refused."""
    email = raw.strip().lower()
    if not EMAIL_FORM.match(email) or len(email) > 255:
        raise Refused("That does not look like an email address.")
    domain = email.rsplit("@", 1)[1]
    if domain == DEMO_DOMAIN or domain.endswith(".test"):
        raise Refused("A demo or test address cannot be used for the real admin. Use your own email address.")
    return email


def clean_name(raw: str) -> str:
    name = " ".join(raw.split())
    if len(name) < 3 or len(name) > 160:
        raise Refused("The full name must be 3 to 160 characters.")
    if name.lower().startswith("[demo]"):
        raise Refused("A name starting with [DEMO] is reserved for demo data.")
    return name


def ask_details(
    prompt: Callable[[str], str] = getpass.getpass, ask: Callable[[str], str] = input, attempts: int = 5
) -> tuple[str, str, str]:
    """(full name, email, password): name and email shown as typed, the password hidden and asked twice."""
    name = clean_name(ask("Full name (for example Nora MedLink Admin): "))
    email = clean_email(ask("Email address: "))
    for _ in range(attempts):
        first = prompt("Password for the new admin: ")
        problems = strength_problems(first, email)
        if problems:
            print("Too weak. It needs: " + "; ".join(problems) + ".")
            continue
        if prompt("Type it again: ") != first:
            print("The two entries do not match. Try again.")
            continue
        return name, email, first
    raise Refused("Too many attempts. Nothing was created.")


def create_admin(conn, name: str, email: str, password: str, hash_fn, verify_fn) -> None:
    """Insert the one admin row (and an audit row when that table exists); raise to roll back if anything is off."""
    from sqlalchemy import inspect, text

    email = email.strip().lower()
    if conn.execute(text("select count(*) from users where lower(email) = :email"), {"email": email}).scalar():
        raise Refused(f"An account with the email {email} already exists. Nothing was created.")
    new_hash = hash_fn(password)
    if not verify_fn(password, new_hash):
        raise Refused("The new hash did not match the password. Nothing was created.")
    conn.execute(
        text(
            "insert into users (full_name, email, hashed_password, role, phone, is_active, is_email_verified, "
            "is_identity_verified, email_reminders) "
            "values (:name, :email, :hash, 'ADMIN', '', true, false, true, true)"
        ),
        {"name": name, "email": email, "hash": new_hash},
    )
    stored = conn.execute(
        text("select hashed_password, role, is_active from users where email = :email"), {"email": email}
    ).one()
    if stored.role != "ADMIN" or not stored.is_active or not verify_fn(password, stored.hashed_password):
        raise Refused("The new account did not read back correctly. Nothing was created.")
    if "audit_logs" in inspect(conn).get_table_names():
        _audit(conn, email)


def _audit(conn, email: str) -> None:
    """One audit row, only when the table has the columns we know; never blocks the creation."""
    from sqlalchemy import inspect, text

    columns = {c["name"] for c in inspect(conn).get_columns("audit_logs")}
    if not {"actor_id", "actor_role", "action", "target_type", "target_id", "detail"} <= columns:
        return
    user_id = conn.execute(text("select id from users where email = :email"), {"email": email}).scalar()
    conn.execute(
        text(
            "insert into audit_logs (actor_id, actor_role, action, target_type, target_id, detail) "
            "values (:uid, 'ADMIN', 'admin_created_by_script', 'user', :uid, 'created with scripts/create_neon_admin.py')"
        ),
        {"uid": user_id},
    )


def check_connection(conn) -> None:
    from sqlalchemy import text

    conn.execute(text("select 1 from users limit 1"))


def main(
    argv: list[str] | None = None,
    *,
    prompt: Callable[[str], str] = getpass.getpass,
    ask: Callable[[str], str] = input,
    engine_factory=None,
) -> int:
    parser = argparse.ArgumentParser(description="Create one real admin account on Neon.")
    parser.add_argument("--check", action="store_true", help="only check the connection; change nothing")
    args = parser.parse_args(argv)
    try:
        from sqlalchemy import create_engine

        engine_factory = engine_factory or create_engine
        url = read_neon_url()
        check_host(url)
        check_not_committable()
        if args.check:
            with engine_factory(url).connect() as conn:
                check_connection(conn)
            print("Connected. Nothing was changed.")
            return 0
        from auth import hash_password, verify_password

        name, email, password = ask_details(prompt, ask)
        with engine_factory(url).begin() as conn:  # one transaction: all of it or none of it
            create_admin(conn, name, email, password, hash_password, verify_password)
        print(f"Admin created: {email}")
        return 0
    except Refused as why:
        print(str(why))
        return 1
    except (KeyboardInterrupt, EOFError):
        print("Cancelled. Nothing was created.")
        return 1
    except Exception as exc:  # never show a library message: it can hold the connection string
        print(f"Could not complete ({type(exc).__name__}). Nothing was created.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
