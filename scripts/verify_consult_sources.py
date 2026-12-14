"""Check that every quote in the consultation knowledge base is really in the source it cites.

    python -I scripts/verify_consult_sources.py <folder with the source texts>

The source texts are not stored in the repository (they belong to their publishers). Fetch them yourself, one text file
each, and name them like this inside the folder:

  ng136.txt     NICE NG136, the recommendations page, saved as text      https://www.nice.org.uk/guidance/ng136/chapter/Recommendations
  ng28.txt      NICE NG28, the recommendations page                      https://www.nice.org.uk/guidance/ng28/chapter/Recommendations
  ng109.txt     NICE NG109, the recommendations page                     https://www.nice.org.uk/guidance/ng109/chapter/Recommendations
  ng84.txt      NICE NG84, the recommendations page                      https://www.nice.org.uk/guidance/ng84/chapter/Recommendations
  cg184.txt     NICE CG184, the recommendations page                     https://www.nice.org.uk/guidance/cg184/chapter/Recommendations
  who.txt       WHO Model List of Essential Medicines, 24th list (2025), text of the PDF   https://doi.org/10.2471/B09474
  drap.txt      DRAP notification of 20-10-2025 (a scanned PDF), one block per page, each starting with a line
                "=== PAGE n ===" (n is the PDF page number), made with any OCR

It prints one line per problem and exits with 1 if any quote is missing. Run it again whenever a row changes or a
guideline is updated: a guideline that has changed is a reason to review the row, not to keep the old quote.
Only the file names are read from the command line; nothing is executed from the source files.
"""

from __future__ import annotations

import csv
import re
import sys
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "backend" / "services" / "knowledge" / "data"
NICE_FILES = {"ng136": "ng136", "ng28": "ng28", "ng109": "ng109", "ng84": "ng84", "cg184": "cg184"}


def norm(text: str) -> str:
    text = text.replace("‑", "-").replace("‐", "-").replace("", " ")
    return re.sub(r"\s+", " ", text).strip()


def source_key(url: str) -> str:
    for key in NICE_FILES:
        if url.rstrip("/").endswith("/" + key):
            return key
    if "10.2471/B09474" in url:
        return "who"
    if "dra.gov.pk" in url:
        return "drap"
    raise SystemExit(f"unknown source url: {url}")


def main(folder: Path) -> int:
    texts = {name: norm((folder / f"{name}.txt").read_text(encoding="utf-8", errors="ignore")) for name in (*NICE_FILES, "who")}
    drap_raw = (folder / "drap.txt").read_text(encoding="utf-8", errors="ignore")
    drap_pages = {int(m[1]): norm(m[2]) for m in re.finditer(r"=== PAGE (\d+) ===\n(.*?)(?==== PAGE|\Z)", drap_raw, re.S)}
    problems, checked = [], 0
    for table, id_column in (("consult_medicines", "entry_id"), ("consult_gates", "gate_id")):
        with open(DATA / f"{table}.csv", encoding="utf-8", newline="") as handle:
            for row in csv.DictReader(handle):
                key = source_key(row["source_url"])
                for fragment in row["source_quote"].split(" … "):
                    checked += 1
                    if key == "drap":
                        page = int(re.search(r"PDF page (\d+)", row["source_ref"]).group(1))
                        found = norm(fragment) in drap_pages.get(page, "")
                    else:
                        found = norm(fragment) in texts[key]
                    if not found:
                        problems.append(f"{table}:{row[id_column]}: not found in {key}: {fragment[:90]}")
                # every row must carry what a clinician needs to find the source again
                for column in ("source_org", "source_title", "source_ref", "source_date", "source_url", "review_status"):
                    if not row[column].strip():
                        problems.append(f"{table}:{row[id_column]}: empty {column}")
    for line in problems:
        print(line)
    print(f"{checked} quote fragments checked, {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    sys.exit(main(Path(sys.argv[1])))
