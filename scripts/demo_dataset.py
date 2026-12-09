"""The synthetic demo dataset: about 600 home-visit doctors, 500 patients, 2,000 appointments, 1,000 lab reports and
294 home visits, all made up and all marked as demo data (every name starts "[DEMO]", every email ends
@demo.noramedlink.test, doctor PMDC numbers are 7-digit numbers from 9900001 that no real doctor has).

    backend\\venv\\Scripts\\python.exe scripts\\demo_dataset.py estimate                 size it on a scratch local database, then drop it
    backend\\venv\\Scripts\\python.exe scripts\\demo_dataset.py seed   --target local   write it (safe to repeat: "already seeded")
    backend\\venv\\Scripts\\python.exe scripts\\demo_dataset.py seed   --target local --reset      remove the demo rows, then write again
    backend\\venv\\Scripts\\python.exe scripts\\demo_dataset.py status --target local   counts, doctors per city and specialty, sizes
    backend\\venv\\Scripts\\python.exe scripts\\demo_dataset.py remove --target local   delete the demo rows and nothing else
    backend\\venv\\Scripts\\python.exe scripts\\demo_dataset.py logins --target local   new random passwords for the three demo logins, saved in .env (not printed)
    ... --target neon      the same, on NEON_DATABASE_URL from .env (add --yes for seed --reset and remove)

--target local needs DATABASE_URL in .env to point to localhost. --target neon reads NEON_DATABASE_URL from .env for
this one command only (the app never reads it; never printed) and needs a *.neon.tech host. The backend must have started once
against the target so its tables exist (migration 0024). `seed` writes three demo logins (a patient, a doctor and an
admin) with random passwords to .env as DEMO_<TARGET>_<ROLE>_PASSWORD (git-ignored); the passwords are never printed.
The test suites must never be run against Neon: they refuse any database that is not on localhost.
"""

from __future__ import annotations

import argparse
import importlib.util
import os
import secrets
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
SCRATCH_DB = "noramedlink_demo_estimate"
MIN_REVISION = "0024"


def parse() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("seed", "remove", "status", "estimate", "logins"))
    parser.add_argument("--target", choices=("local", "neon"), help="which database (not needed for estimate)")
    parser.add_argument("--reset", action="store_true", help="seed: remove the demo rows first, then write them again")
    parser.add_argument("--yes", action="store_true", help="confirm a destructive command on neon")
    parser.add_argument("--as-of", help="seed: the moment the data is relative to (default now), e.g. 2026-11-28T12:00")
    args = parser.parse_args()
    if args.command != "estimate" and not args.target:
        parser.error(f"{args.command} needs --target local or --target neon")
    return args


def select_database(target: str) -> None:
    """Point this process at the target before the backend modules read their settings (real environment variables win)."""
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))
    os.environ.setdefault("DISABLE_PAID_SERVICES", "1")  # no AI, OCR, mail or Stripe call from this process
    if target == "neon":
        from dotenv import dotenv_values

        url = (dotenv_values(ROOT / ".env").get("NEON_DATABASE_URL") or "").strip().strip('"').strip("'")
        if not url:
            sys.exit("ABORT: .env has no NEON_DATABASE_URL (the Neon direct connection string).")
        os.environ["DATABASE_URL"] = url


def check_host(target: str, url: str) -> None:
    from sqlalchemy.engine import make_url

    host = make_url(url).host or ""
    if target == "local" and host not in LOCAL_HOSTS:
        sys.exit("ABORT: --target local, but DATABASE_URL does not point to localhost.")
    if target == "neon" and (host in LOCAL_HOSTS or not host.endswith(".neon.tech")):
        sys.exit("ABORT: --target neon, but NEON_DATABASE_URL in .env is not a *.neon.tech host.")
    print(f"Target: {target} database ({'localhost' if target == 'local' else 'host not shown'}).")


def load_generator():
    spec = importlib.util.spec_from_file_location(
        "icse_generator", ROOT / "scripts" / "icse_bench" / "generate_patients.py"
    )
    generator = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(generator)
    return generator


def mb(size: int) -> str:
    return f"{size / 1_048_576:.1f} MB"


def revision(conn) -> str:
    from sqlalchemy import text

    row = conn.execute(text("select version_num from alembic_version")).first()
    return row[0] if row else ""


def require_migrated(conn) -> None:
    if revision(conn) < MIN_REVISION:
        sys.exit(
            f"ABORT: the database is at revision {revision(conn) or 'none'}; start the backend once so it reaches {MIN_REVISION}."
        )


def build(as_of: datetime):
    from services.demo_dataset import build_dataset

    generator = load_generator()
    print("Building the dataset in memory ...", flush=True)
    return build_dataset(as_of, generator.lab, generator.LABS)


def print_counts(counts: dict[str, int]) -> None:
    for table, n in counts.items():
        print(f"  {table:28} {n:>7,}")
    print(f"  {'TOTAL':28} {sum(counts.values()):>7,}")


def write_logins(target: str, logins: dict[str, str]) -> Path:
    from services.demo_dataset import names

    emails = {"patient": names.patient_email(1), "doctor": names.doctor_email(1), "admin": names.ADMIN_EMAIL}
    path = ROOT / ".env"
    keys = {f"DEMO_{target.upper()}_{role.upper()}_PASSWORD": logins[role] for role in emails}
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    lines = [line for line in lines if line.split("=", 1)[0].strip() not in keys]
    lines += [f"{key}={value}" for key, value in keys.items()]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def new_logins() -> dict[str, str]:
    return {role: secrets.token_urlsafe(18) for role in ("patient", "doctor", "admin")}


def logins(args: argparse.Namespace) -> None:
    """New random passwords for the three demo logins (patient 1, doctor 1, the admin), without reseeding anything: they are
    hashed into those three accounts and written to the git-ignored .env as DEMO_<TARGET>_<ROLE>_PASSWORD, never printed."""
    from sqlalchemy import text

    from auth import hash_password
    from database import engine
    from services.demo_dataset import names

    if args.target == "neon" and not args.yes:
        sys.exit("ABORT: changing passwords on neon needs --yes.")
    new = new_logins()
    emails = {"patient": names.patient_email(1), "doctor": names.doctor_email(1), "admin": names.ADMIN_EMAIL}
    with engine.begin() as conn:  # all three or none: a missing account aborts and rolls back
        require_migrated(conn)
        for role, email in emails.items():
            changed = conn.execute(
                text("update users set hashed_password = :hash where email = :email"),
                {"hash": hash_password(new[role]), "email": email},
            ).rowcount
            if changed != 1:
                sys.exit(
                    f"ABORT: expected one {role} demo account ({email}), found {changed}. Seed the dataset first; nothing was changed."
                )
    write_logins(args.target, new)
    print(
        f"New passwords set for the three demo logins on {args.target}; saved in .env as DEMO_{args.target.upper()}_<ROLE>_PASSWORD (not printed)."
    )


def seed(args: argparse.Namespace) -> None:
    from database import engine
    from services import clock
    from services.demo_dataset import writer

    as_of = (
        datetime.fromisoformat(args.as_of).replace(tzinfo=clock.zone()).astimezone(UTC)
        if args.as_of
        else writer.clock_now()
    )
    with engine.connect() as conn:
        require_migrated(conn)
        present = len(writer.demo_user_ids(conn))
        retired = len(writer.old_user_ids(conn))
    if present and not args.reset:
        print(f"Already seeded: {present:,} demo users exist. Nothing was changed (use --reset to remove and rebuild).")
        return
    if present and args.target == "neon" and not args.yes:
        sys.exit("ABORT: --reset on neon removes the existing demo rows first; add --yes to confirm.")
    data = build(as_of)
    logins = new_logins()
    print("Writing ...", flush=True)
    with engine.begin() as conn:
        removed = writer.remove(conn) if present or retired else {}
        if removed.get("users"):
            print(
                f"  removed {removed['users']:,} earlier demo users first ({retired} from the retired home-visit seed)"
            )
        counts = writer.write(conn, data, logins)
    path = write_logins(args.target, logins)
    print("Rows written:")
    print_counts(counts)
    with engine.connect() as conn:
        print(f"Database size now: {mb(writer.database_size(conn))}")
    print(
        f"Demo logins (patient, doctor, admin) were written to {path.name} as DEMO_{args.target.upper()}_*_PASSWORD (git-ignored). The passwords are not shown."
    )


def status(args: argparse.Namespace) -> None:
    from collections import Counter

    from sqlalchemy import text

    from database import engine
    from services.demo_dataset import writer

    with engine.connect() as conn:
        counts = writer.demo_counts(conn)
        if not counts:
            print("No demo data in this database.")
            print(f"Database size: {mb(writer.database_size(conn))}")
            return
        print("Demo rows per table:")
        print_counts(counts)
        rows = conn.execute(
            text(
                "select dp.city, dp.specialization, dp.home_visits_enabled from doctor_profiles dp join users u on u.id = dp.user_id "
                "where u.email like :like"
            ),
            {"like": writer.DEMO_LIKE},
        ).all()
        per_city = Counter(r[0] for r in rows)
        per_specialty = Counter(r[1] for r in rows)
        print("Doctors per city:", ", ".join(f"{c} {n}" for c, n in per_city.most_common()))
        print("Doctors per specialty:", ", ".join(f"{c} {n}" for c, n in per_specialty.most_common()))
        print(f"Home visits switched on: {sum(r[2] for r in rows)} of {len(rows)} doctors")
        print(f"Database size: {mb(writer.database_size(conn))}")


def remove(args: argparse.Namespace) -> None:
    from database import engine
    from services.demo_dataset import writer

    if args.target == "neon" and not args.yes:
        sys.exit("ABORT: remove on neon deletes the demo rows; add --yes to confirm.")
    with engine.begin() as conn:
        done = writer.remove(conn)
    print(
        f"Removed {done['users']:,} demo users and {done['audit_logs']:,} audit rows (everything else was left alone)."
    )


def estimate(args: argparse.Namespace) -> None:
    """Seed a throwaway local database with the whole dataset, measure it, and drop it."""
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url

    from database import DATABASE_URL
    from services.demo_dataset import writer

    base = make_url(DATABASE_URL)
    if (base.host or "") not in LOCAL_HOSTS:
        sys.exit("ABORT: estimate runs on a scratch database on localhost, and DATABASE_URL does not point there.")
    admin = create_engine(base.set(database="postgres"), isolation_level="AUTOCOMMIT")
    scratch_url = base.set(database=SCRATCH_DB)
    with admin.connect() as conn:
        conn.execute(text(f"DROP DATABASE IF EXISTS {SCRATCH_DB} WITH (FORCE)"))
        conn.execute(text(f"CREATE DATABASE {SCRATCH_DB}"))
    try:
        env = {**os.environ, "DATABASE_URL": scratch_url.render_as_string(hide_password=False)}
        migrate = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, capture_output=True, text=True
        )
        if migrate.returncode:
            sys.exit("ABORT: the scratch database could not be migrated.")
        engine = create_engine(scratch_url)
        with engine.connect() as conn:
            baseline_db, baseline = writer.database_size(conn), writer.table_sizes(conn)
        data = build(writer.clock_now())
        print("Writing to the scratch database ...", flush=True)
        with engine.begin() as conn:
            counts = writer.write(conn, data, new_logins())
        with engine.connect() as conn:
            after_db, after = writer.database_size(conn), writer.table_sizes(conn)
        engine.dispose()
    finally:
        with admin.connect() as conn:
            conn.execute(text(f"DROP DATABASE IF EXISTS {SCRATCH_DB} WITH (FORCE)"))
    print("\nRows per table and the space each table (with its indexes) takes:")
    print(f"  {'table':28} {'rows':>8} {'size':>10}")
    total_rows = 0
    for table, n in sorted(counts.items(), key=lambda kv: -after.get(kv[0], 0)):
        total_rows += n
        print(f"  {table:28} {n:>8,} {mb(after.get(table, 0) - baseline.get(table, 0)):>10}")
    added = after_db - baseline_db
    print(f"  {'TOTAL':28} {total_rows:>8,} {mb(added):>10}")
    print(f"\nA migrated database with no rows is about {mb(baseline_db)}; the dataset adds about {mb(added)}.")
    print(
        f"Projected size of the database after seeding: about {mb(baseline_db + added)} of the 512 MB free tier "
        f"({(baseline_db + added) / (512 * 1_048_576):.0%})."
    )
    print("The scratch database was dropped.")


def main() -> int:
    args = parse()
    target = args.target or "local"
    select_database(target)
    from database import DATABASE_URL

    check_host(target, DATABASE_URL)
    {"seed": seed, "status": status, "remove": remove, "estimate": estimate, "logins": logins}[args.command](args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
