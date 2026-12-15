"""Build the ICD-10-CM table used to map a doctor's diagnosis to a code (consultation decision support).

Source: ICD-10-CM FY2027 (effective 1 October 2026 to 30 September 2027), published by CMS and CDC/NCHS. A U.S.
government work, public domain. Download these from https://www.cms.gov/medicare/coding-billing/icd-10-codes into
data/icd10cm-fy2027/ (git-ignored):
  2027-code-descriptions-tabular-order.zip   (the code list: valid, billable codes with their descriptions)
  2027-code-tables-tabular-index.zip         (the tabular list and the Alphabetic Index as XML)
Run from the repo root:  backend\\venv\\Scripts\\python.exe scripts\\icd10_import\\build.py

Writes backend/services/knowledge/data/icd10cm.csv.gz, one row per valid code:
  code (with its dot), description, terms (the tabular list's inclusion terms for the code, ";"-separated, inherited
  from its parent categories, then the Alphabetic Index entries that point at the code), chapter (first letter).
The archives are read as data only (zipfile, never extracted or run); an XML file with a DOCTYPE or entity is refused.
"""

from __future__ import annotations

import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "icd10cm-fy2027"
OUT = ROOT / "backend" / "services" / "knowledge" / "data" / "icd10cm.csv.gz"


def dotted(code: str) -> str:
    return code if len(code) <= 3 else f"{code[:3]}.{code[3:]}"


def read_codes() -> dict[str, str]:
    archive = zipfile.ZipFile(RAW / "2027-code-descriptions-tabular-order.zip")
    text = archive.read("Code Descriptions/icd10cm_codes_2027.txt").decode("latin-1")
    codes = {}
    for line in text.splitlines():
        if line.strip():
            code, description = line[:7].strip(), line[8:].strip()
            codes[dotted(code)] = description
    return codes


def read_terms() -> dict[str, list[str]]:
    archive = zipfile.ZipFile(RAW / "2027-code-tables-tabular-index.zip")
    data = archive.read("Table and Index/icd10cm_tabular_2027.xml")
    if b"<!ENTITY" in data or b"<!DOCTYPE" in data:
        sys.exit("The tabular XML declares a DOCTYPE or entity: refusing to parse it.")
    root = ET.fromstring(data)
    terms: dict[str, list[str]] = {}

    def walk(diag: ET.Element, inherited: list[str]) -> None:
        own = [note.text.strip() for note in diag.findall("inclusionTerm/note") if note.text and note.text.strip()]
        found = [*inherited, *own]
        code = (diag.findtext("name") or "").strip()
        if code:
            terms[code] = found
        for child in diag.findall("diag"):
            walk(child, found)

    for chapter in root.iter("chapter"):
        for section in chapter.findall("section"):
            for diag in section.findall("diag"):
                walk(diag, [])
    return terms


def read_index(valid: set[str]) -> dict[str, list[str]]:
    """The Alphabetic Index: a main term with its nested terms points at a code ("Cough" > "psychogenic" > F45.8).
    Entries that only say "see ..." have no code and are skipped; so are partial codes ending in a dash."""
    archive = zipfile.ZipFile(RAW / "2027-code-tables-tabular-index.zip")
    data = archive.read("Table and Index/icd10cm_index_2027.xml")
    if b"<!ENTITY" in data or b"<!DOCTYPE" in data:
        sys.exit("The index XML declares a DOCTYPE or entity: refusing to parse it.")
    found: dict[str, list[str]] = {}

    def title(node: ET.Element) -> str:
        element = node.find("title")
        # the term itself, without its non-essential modifiers (the <nemod> parts in brackets)
        return " ".join((element.text or "").split()) if element is not None else ""

    def walk(node: ET.Element, path: list[str], name: str | None = None) -> None:
        here = [*path, name if name is not None else title(node)]
        code = (node.findtext("code") or "").strip()
        if code in valid:
            found.setdefault(code, []).append(" ".join(part for part in here if part))
        for child in node.findall("term"):
            walk(child, here)

    for main_term in ET.fromstring(data).iter("mainTerm"):
        # "Asthma, asthmatic" names the same thing two ways: each way is a term of its own
        for variant in title(main_term).split(","):
            walk(main_term, [], variant.strip())
    return found


def main() -> None:
    codes, terms = read_codes(), read_terms()
    for code, entries in read_index(set(codes)).items():
        terms[code] = [*terms.get(code, []), *entries]
    rows = [
        {
            "code": code,
            "description": description,
            "terms": ";".join(dict.fromkeys(t.replace(";", ",") for t in terms.get(code, []))),
            "chapter": code[0],
        }
        for code, description in codes.items()
    ]
    frame = pd.DataFrame(rows).sort_values("code")
    frame.to_csv(OUT, index=False, compression="gzip")
    print(f"{len(frame):,} codes, {(frame['terms'] != '').sum():,} with inclusion terms -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
