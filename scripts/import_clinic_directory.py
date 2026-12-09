"""Loads the Islamabad clinic and doctor listings (a Google Maps CSV you collected) into the clinic_directory table.

The rows are public listings: unverified and not on Nora. They go into their own table, never into users or doctors, so
they can never be matched or offered a home-visit request and never carry a PMDC badge. The CSV is not in git (data/).

    backend\\venv\\Scripts\\python.exe scripts\\import_clinic_directory.py import --dry-run         what would happen, no database needed
    backend\\venv\\Scripts\\python.exe scripts\\import_clinic_directory.py import --target local     write it (safe to repeat: updates, never duplicates)
    backend\\venv\\Scripts\\python.exe scripts\\import_clinic_directory.py status --target local     counts per specialty group
    backend\\venv\\Scripts\\python.exe scripts\\import_clinic_directory.py remove --target local     delete the imported listings and nothing else
    ... --target neon --yes      the same on NEON_DATABASE_URL from .env (writing to neon needs --yes)

Options: --csv PATH (default data/islamabad_doctors_clean.csv), --collected-on YYYY-MM-DD (default 2026-12-06).
--target local needs DATABASE_URL in .env to point to localhost. --target neon reads NEON_DATABASE_URL from .env (a
*.neon.tech host); the database must already be migrated to 0026 (start the backend once). Never run the test suites
against Neon: they refuse any database that is not on localhost.
"""

import argparse
import csv
import os
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
MIN_REVISION = "0026"
DEFAULT_CSV = ROOT / "data" / "islamabad_doctors_clean.csv"
DEFAULT_COLLECTED_ON = "2026-12-06"


def parse() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("import", "status", "remove"))
    parser.add_argument("--target", choices=("local", "neon"), help="which database (not needed for import --dry-run)")
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--collected-on", default=DEFAULT_COLLECTED_ON, help="the date the listings were collected")
    parser.add_argument("--dry-run", action="store_true", help="import: clean the file and report, write nothing")
    parser.add_argument("--yes", action="store_true", help="confirm a write on neon")
    args = parser.parse_args()
    try:
        args.collected_on = date.fromisoformat(args.collected_on)
    except ValueError:
        parser.error("--collected-on must look like 2026-12-06")
    if args.command == "import" and args.dry_run:
        return args
    if not args.target:
        parser.error(f"{args.command} needs --target local or --target neon")
    return args


def select_database(target: str) -> None:
    """Point this process at the target before the backend modules read their settings."""
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))
    os.environ.setdefault("DISABLE_PAID_SERVICES", "1")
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


def read_csv(path: Path) -> list[dict[str, str]]:
    if not path.exists():
        sys.exit(f"ABORT: {path} not found. The CSV is not in git; put it at data/islamabad_doctors_clean.csv.")
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def report(result) -> None:
    from collections import Counter

    print(f"Rows kept: {len(result.kept)}; skipped: {len(result.skipped)}")
    for reason, count in result.reasons().items():
        print(f"  skipped {count:>3}  {reason}")
    for title, reason in result.skipped[:10]:
        print(f"    - {title[:60]} ({reason})")
    print(f"  with no phone listed: {sum(c.phone is None for c in result.kept)}")
    print("  per specialty group:")
    for group, count in Counter(c.specialty for c in result.kept).most_common():
        print(f"    {group:14} {count:>4}")


def require_migrated(conn) -> None:
    from sqlalchemy import text

    row = conn.execute(text("select version_num from alembic_version")).first()
    current = row[0] if row else ""
    if current < MIN_REVISION:
        sys.exit(f"ABORT: the database is at revision {current or 'none'}; start the backend once so it reaches {MIN_REVISION}.")


def main() -> None:
    args = parse()
    if args.command == "import" and args.dry_run:
        os.chdir(BACKEND)
        sys.path.insert(0, str(BACKEND))
        from services.clinic_directory.cleaning import clean_rows

        report(clean_rows(read_csv(args.csv)))
        print("Dry run: nothing was written.")
        return

    # Refuse before any connection is made: a write to neon needs --yes (and a Neon backup branch to fall back on).
    if args.target == "neon" and args.command in ("import", "remove") and not args.yes:
        sys.exit("ABORT: writing to neon needs --yes. Run with --dry-run first, and make sure a Neon backup branch exists.")

    select_database(args.target)
    from sqlalchemy import delete, func, select

    from database import DATABASE_URL, SessionLocal, engine
    from models import ClinicListing
    from services.clinic_directory import SOURCE
    from services.clinic_directory.cleaning import clean_rows

    check_host(args.target, DATABASE_URL)
    with engine.connect() as conn:
        require_migrated(conn)

    with SessionLocal() as db:
        if args.command == "status":
            rows = db.execute(select(ClinicListing.specialty, func.count()).group_by(ClinicListing.specialty)).all()
            print(f"Listings in clinic_directory: {sum(n for _, n in rows)}")
            for group, count in sorted(rows, key=lambda r: -r[1]):
                print(f"  {group:14} {count:>4}")
            return

        if args.command == "remove":
            removed = db.execute(delete(ClinicListing).where(ClinicListing.source == SOURCE)).rowcount
            db.commit()
            print(f"Removed {removed} listings (source: {SOURCE}).")
            return

        result = clean_rows(read_csv(args.csv))
        report(result)
        existing = {row.listing_key: row for row in db.scalars(select(ClinicListing))}
        added = updated = 0
        for item in result.kept:
            fields = {
                "title": item.title,
                "category": item.category,
                "specialty": item.specialty,
                "address": item.address,
                "phone": item.phone,
                "rating": item.rating,
                "review_count": item.review_count,
                "latitude": item.latitude,
                "longitude": item.longitude,
                "source": SOURCE,
                "collected_on": args.collected_on,
            }
            row = existing.get(item.listing_key)
            if row is None:
                db.add(ClinicListing(listing_key=item.listing_key, **fields))
                added += 1
            elif any(getattr(row, name) != value for name, value in fields.items()):
                for name, value in fields.items():
                    setattr(row, name, value)
                updated += 1
        db.commit()
        total = db.scalar(select(func.count()).select_from(ClinicListing))
        print(f"Added {added}, updated {updated}, unchanged {len(result.kept) - added - updated}. Listings in the table: {total}.")


if __name__ == "__main__":
    main()
