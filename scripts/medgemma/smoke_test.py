"""End-to-end check of the summary job with the REAL model and the real database code (synthetic test users only).

    1. tests/e2e/fixtures.py setup test-results/e2e-users.json     (a patient with reports, a doctor; phase0-test- users)
    2. backend\\venv\\Scripts\\python.exe scripts\\medgemma\\smoke_test.py
    3. tests/e2e/fixtures.py cleanup

It starts the llama.cpp server on localhost, turns MEDGEMMA_ENABLED on for this process only, regenerates the patient's summary
(which must come back at once with status "queued"), then runs the background job once and reports the outcome. The database
must be a local one (the e2e fixtures refuse anything else). Nothing is printed but the synthetic summary and its status.
"""

import asyncio
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts" / "medgemma"))
os.environ["MEDGEMMA_ENABLED"] = "1"
os.environ["MEDGEMMA_URL"] = "http://127.0.0.1:8089"
os.environ["DISABLE_PAID_SERVICES"] = "0"  # the model is local; AI providers stay off because no key is read for this check
os.environ["AI_API_KEY"] = ""

from measure import start  # noqa: E402

from config import settings  # noqa: E402
from database import SessionLocal  # noqa: E402
from models import User  # noqa: E402
from services.icse import ai_jobs, versions  # noqa: E402


async def main() -> None:
    users = json.loads((ROOT / "test-results" / "e2e-users.json").read_text(encoding="utf-8"))["users"]
    assert settings.medgemma_enabled, "MEDGEMMA_ENABLED did not take effect"
    host = settings.medgemma_url
    assert "127.0.0.1" in host, host
    with SessionLocal() as db:
        patient = db.query(User).filter(User.email == users["patient"]["email"]).one()
        doctor = db.query(User).filter(User.email == users["doctorWithAccess"]["email"]).one()
        started = time.perf_counter()
        summary, created = await versions.regenerate(db, patient, doctor)
        returned = time.perf_counter() - started
        status = ai_jobs.status_of(summary.content_json)
        print(f"regenerate returned in {returned:.2f} s: version {summary.version}, created={created}, ai status={status!r}")
        print("rule sentence shown meanwhile:", summary.content_json["key_findings"]["text"][:160])
        assert returned < 5 and status in ("queued", None), "regenerate must not wait for the model"
        if status is None:  # same inputs as an earlier version: nothing new to write
            print("The summary was already current; nothing queued.")
            return
        process, load_seconds = start(4, 2048)
        try:
            print(f"model loaded in {load_seconds:.1f} s; writing ...", flush=True)
            started = time.perf_counter()
            final = await ai_jobs.process(db, summary.id)
            print(f"job finished in {time.perf_counter() - started:.0f} s: status={final!r}")
        finally:
            process.terminate()
            process.wait(timeout=30)
        db.refresh(summary)
        key = summary.content_json["key_findings"]
        print("source:", key["source"], "| summary.source column:", summary.source)
        print("ai:", {k: v for k, v in key["ai"].items() if k not in ("queued_at",)})
        print("paragraph shown:", key["text"][:400])
        print("label in the stored text:", "AI-generated (MedGemma), not clinically validated" in summary.summary_text or final != "ready")


if __name__ == "__main__":
    asyncio.run(main())
