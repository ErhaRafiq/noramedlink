"""The summary test cases: one per synthetic patient (icse_samples/, from scripts/icse_bench/generate_patients.py).

Each case is built with the project's own code, exactly as the live summary is: the patient's generated reports are read
by the rule-based extractor, put through the summary builder, and the facts the AI is allowed to reword are listed by
services/icse/wording.facts(). Nothing here calls a model. Synthetic data only: no real patient, no identity.
"""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from services.icse import medgemma_wording  # noqa: E402
from services.icse.entities import extract_entities  # noqa: E402
from services.icse.flags import printed_date  # noqa: E402
from services.icse.summary import build_content  # noqa: E402
from services.icse.wording import INSTRUCTIONS as INSTRUCTIONS_V1  # noqa: E402
from services.icse.wording import facts  # noqa: E402

TODAY = date(2026, 12, 1)  # fixed, so the facts (and so the benchmark) do not change from day to day


def load_cases() -> list[dict]:
    """[{patient, content, facts, instructions, prompt}] for every synthetic patient, oldest report first."""
    folders = sorted(p for p in (ROOT / "icse_samples").glob("icse-p*") if p.is_dir())
    if not folders:
        raise SystemExit("Run scripts/icse_bench/generate_patients.py first.")
    cases = []
    for folder in folders:
        sources = []
        for index, item in enumerate(json.loads((folder / "entities.json").read_text(encoding="utf-8"))):
            entities = extract_entities((folder / item["file"]).read_text(encoding="utf-8"))
            sources.append(
                {
                    "report_id": index + 1,
                    "title": item["file"],
                    "kind": "report",
                    "date": printed_date(entities) or item["date"],
                    "date_source": "printed in the report",
                    "entities": entities,
                }
            )
        sources.sort(key=lambda s: s["date"] or "")
        content = build_content(sources, [], [], TODAY, None)
        text = facts(content)
        cases.append(
            {
                "patient": folder.name,
                "content": content,
                "facts": text,
                "instructions": medgemma_wording.INSTRUCTIONS,  # what the app sends now (v2, with the example)
                "instructions_v1": INSTRUCTIONS_V1,
                "prompt": f"Facts:\n{text}",
            }
        )
    return cases


if __name__ == "__main__":
    for case in load_cases():
        lines = case["facts"].count("\n") + 1 if case["facts"] else 0
        words = len((case["instructions"] + " " + case["prompt"]).split())
        print(f"{case['patient']}: {lines} fact lines, about {words} words in the prompt")
