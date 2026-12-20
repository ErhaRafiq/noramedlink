"""The common-tests list a doctor picks from (demo knowledge base, not clinically reviewed; a doctor can type any test)."""

import csv
from functools import lru_cache
from pathlib import Path

_FILE = Path(__file__).resolve().parent.parent / "knowledge" / "data" / "test_catalogue.csv"


@lru_cache(maxsize=1)
def tests() -> list[dict[str, str]]:
    with _FILE.open(encoding="utf-8", newline="") as handle:
        return [{"name": r["name"].strip(), "prep": r["prep"].strip()} for r in csv.DictReader(handle)]
