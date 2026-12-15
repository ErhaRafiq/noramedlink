"""The hand-verified DRAP registration table: no number is ever guessed, and an unverified row says so."""

from __future__ import annotations

import re

from services.consult import candidates, drap_registry
from services.consult import pathways as kb


def test_every_row_is_unverified_or_complete():
    for row in drap_registry.rows():
        filled = [
            k
            for k in ("brand", "strength", "form", "drap_registration_no", "verified_date", "verified_by")
            if row[k].strip()
        ]
        assert len(filled) in (0, 6), f"{row['generic']}: a partly filled row (a number needs brand, date and verifier)"
        if row["drap_registration_no"].strip():
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["verified_date"].strip())


def test_shipped_table_has_no_invented_numbers():
    # The file ships empty: numbers are typed in by a person after a lookup on DRAP's site.
    assert not any(r["drap_registration_no"].strip() for r in drap_registry.rows())


def test_unverified_generic_reads_not_verified():
    view = drap_registry.lookup("metformin")
    assert view["status"] == "not_verified" and view["text"] == "DRAP registration not verified"
    assert view["products"] == [] and "provisional" in view["disclaimer"]


def test_class_has_no_single_registration():
    assert drap_registry.lookup("ACE inhibitor")["status"] == "not_applicable"


def test_every_single_medicine_in_the_kb_has_a_row_or_is_a_class():
    generics = {r["generic"] for r in drap_registry.rows()}
    for e in kb.entries():
        if e["kind"] in ("class", "test"):
            continue
        view = drap_registry.lookup(e["medicine"], e["components"])
        if view["status"] == "not_applicable":
            continue
        assert view["generics"] and set(view["generics"]) <= generics


def test_verified_row_is_shown_with_its_number(monkeypatch):
    row = {
        "generic": "metformin", "brand": "Test brand", "strength": "500 mg", "form": "tablet",
        "drap_registration_no": "000000", "verified_date": "2026-12-15", "verified_by": "tester", "source": "x",
    }  # fmt: skip
    monkeypatch.setattr(drap_registry, "rows", lambda: [row])
    view = drap_registry.lookup("metformin")
    assert view["status"] == "verified" and view["products"][0]["drap_registration_no"] == "000000"


def test_candidates_carry_the_registration_view():
    assert "drap_registry" in candidates.__dict__
