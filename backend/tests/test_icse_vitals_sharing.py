"""The clinical summary leaves out blood pressure and sugar when the patient does not share them."""

import json
from datetime import UTC, date, datetime

from services.icse import versions
from services.icse.summary import VITALS_NOT_SHARED, build_content, render_text

TODAY = date(2026, 12, 14)


def vitals_source():
    return versions._vitals_source(
        "basic-vitals:1", datetime(2026, 12, 1, tzinfo=UTC), "BP 190/125 mmHg\nBlood Glucose 320 mg/dL"
    )


def test_shared_vitals_become_flags():
    content = build_content([vitals_source()], [], [], TODAY, None, True)
    subjects = {f["subject"] for f in content["abnormal_results"]}
    assert {"Blood Pressure", "Blood Glucose"} <= subjects
    assert content["vitals_shared"] is True
    assert VITALS_NOT_SHARED not in content["missing_data"]


def test_not_shared_says_so_and_holds_no_value_or_flag():
    # versions.gather leaves the readings out of `sources` when sharing is off; the builder then only words the gap
    content = build_content([], [], [], TODAY, None, False)
    assert content["vitals_shared"] is False
    assert "Blood pressure and sugar not shared by the patient." in content["missing_data"]
    assert "No vitals entered in the app." not in content["missing_data"]
    assert content["abnormal_results"] == [] and content["flags"] == []
    text = json.dumps(content) + render_text(content)
    for value in ("190", "125", "320"):
        assert value not in text
    assert "Blood pressure and sugar not shared by the patient." in render_text(content)


def test_nothing_entered_and_sharing_on_still_says_no_vitals():
    content = build_content([], [], [], TODAY, None, True)
    assert "No vitals entered in the app." in content["missing_data"]
    assert VITALS_NOT_SHARED not in content["missing_data"]


def test_the_sharing_choice_changes_what_a_stored_version_holds():
    with_vitals = {"inputs": {"manifest": {"vitals": "abc", "vitals_shared": True}}}
    older_with_vitals = {"inputs": {"manifest": {"vitals": "abc"}}}  # built before the switch existed
    without_vitals = {"inputs": {"manifest": {"vitals": versions._hash([])}}}
    built_not_shared = {"inputs": {"manifest": {"vitals": "only-spo2", "vitals_shared": False}}}
    assert versions.contains_vitals(with_vitals) is True
    assert versions.contains_vitals(older_with_vitals) is True
    assert versions.contains_vitals(without_vitals) is False
    assert versions.contains_vitals(built_not_shared) is False
    assert versions.contains_vitals(None) is False


def test_a_change_of_the_switch_is_a_stated_reason_for_a_new_version():
    before = {"reports": {}, "vitals": "a", "vitals_shared": True, "medications": [], "versions": {}}
    after = {**before, "vitals": "b", "vitals_shared": False}
    assert "changed whether blood pressure and sugar are shared" in versions.describe_change(before, after)
