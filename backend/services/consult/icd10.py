"""Terminology mapping: a symptom or a condition named in words -> ICD-10-CM codes (stage 3).

BioBERT only finds the words; it does not produce codes. This module maps words to the official FY2027 ICD-10-CM
table (`icd10cm.csv.gz`: CMS/CDC, public domain) through each code's description, the tabular list's inclusion terms
and the Alphabetic Index entries that point at the code ("Sore throat" -> J02.9).

`words_found` is how much of the typed wording appears in the code's text (0 to 100). It is NOT the probability that
the patient has the condition: a symptom code only records what was reported, and a diagnosis is the doctor's.
External-cause codes (V to Y) are never offered. Words that match nothing return nothing: no code is guessed.

Order of the matches: all words found before partly found; then the wording equal to the words typed, then the words in
the order typed; within a
group the more general code first (a shorter code, fewer extra words, the "unspecified" form), because words that say
nothing more do not justify a narrower code.
"""

from __future__ import annotations

import re
from functools import cache
from typing import Any

import pandas as pd
from rapidfuzz import fuzz, process

from services.knowledge.tables import DATA

EXTERNAL_CAUSES = "VWXY"
FULL = 97  # every typed word is in the code's text
NEAR = 85
POSSIBLE = 70
CANDIDATE_LIMIT = 6000


_FILLER = re.compile(
    r"\b(?:site not specified|not specified|unspecified|not elsewhere classified|without complications|nec)\b"
)


def _extra_words(cleaned: str, words: int) -> int:
    """Words in the code's text beyond the ones typed. Phrases like "unspecified" say nothing more, so they do not count."""
    return max(0, len(_FILLER.sub(" ", cleaned).split()) - words)


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", text.lower())).strip()


@cache
def _frame() -> pd.DataFrame:
    return pd.read_csv(DATA / "icd10cm.csv.gz", dtype=str, keep_default_na=False)


@cache
def _index() -> tuple[list[str], list[str], list[int]]:
    """One searchable text per description, inclusion term and index entry (cleaned for matching; the original
    wording is kept as the evidence), each pointing at its row."""
    texts, originals, rows = [], [], []
    for position, row in enumerate(_frame().itertuples(index=False)):
        if row.chapter in EXTERNAL_CAUSES:
            continue
        for original in (row.description, *filter(None, row.terms.split(";"))):
            # a bracketed part and "NOS" do not change what the words say: "Sore throat (acute) NOS" is "sore throat"
            texts.append(_clean(re.sub(r"\([^)]*\)", " ", original)).replace(" nos", ""))
            originals.append(original)
            rows.append(position)
    return texts, originals, rows


@cache
def _by_code() -> dict[str, dict[str, Any]]:
    return {r["code"]: r for r in _frame().to_dict("records")}


def get(code: str) -> dict[str, Any] | None:
    """The code's record, or None when it is not in the table (or is an external cause)."""
    record = _by_code().get((code or "").strip().upper())
    return None if record is None or record["chapter"] in EXTERNAL_CAUSES else record


def match(term: str, scope: str = "condition", limit: int = 3) -> list[dict[str, Any]]:
    """The best codes for the words. `scope` only breaks ties: a symptom prefers the symptom chapter (R), a
    condition prefers the other chapters."""
    query = _clean(term)
    if len(query) < 3:
        return []
    words = len(query.split())
    texts, originals, rows = _index()
    frame = _frame()
    best: dict[int, tuple[tuple, float, str, bool]] = {}
    for _text, coverage, position in process.extract(
        query, texts, scorer=fuzz.token_set_ratio, limit=CANDIDATE_LIMIT, score_cutoff=POSSIBLE
    ):
        row = rows[position]
        cleaned = texts[position]
        code, chapter = frame.iat[row, 0], frame.iat[row, 3]
        bucket = 0 if coverage >= FULL else 1 if coverage >= NEAR else 2
        exact = cleaned == query
        key = (
            bucket,
            0 if exact else 1,
            0 if f" {query} " in f" {cleaned} " else 1,  # the words in the order typed
            0 if (chapter == "R") == (scope == "symptom") else 1,
            _extra_words(cleaned, words),
            0 if cleaned.startswith(query) else 1,
            len(code.replace(".", "")),
            0 if "unspecified" in cleaned else 1,
            code,
        )
        if row not in best or key < best[row][0]:
            best[row] = (key, coverage, originals[position], exact)
    ranked = sorted(best.items(), key=lambda item: item[1][0])
    if ranked:  # a weaker kind of match is never added to pad out the list
        ranked = [item for item in ranked if item[1][0][0] == ranked[0][1][0][0]]
    out = []
    for row, (key, coverage, text, exact) in ranked[:limit]:
        out.append(
            {
                "code": frame.iat[row, 0],
                "description": frame.iat[row, 1],
                "words_found": round(float(coverage), 1),
                "uncertainty": (
                    "the code's wording is the same as the words typed"
                    if exact
                    else "all the words typed are in the code's text; check that it fits"
                    if key[0] == 0
                    else "only some of the words match; check carefully"
                ),
                "matched_text": text,
            }
        )
    return out
