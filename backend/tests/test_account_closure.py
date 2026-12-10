"""Closing an account: the deletion registry stays complete, and the small rules around it."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from services import account_changes, account_closure
from services.email_templates import render


def test_every_column_that_points_at_a_user_is_classified_for_deletion():
    """A new table with a user_id must be listed as DELETE, SCRUB or KEEP, or a deleted account keeps its data."""
    found = account_closure.user_foreign_keys()
    classified = account_closure.classified()
    assert found - classified == set(), f"not classified in services/account_closure.py: {sorted(found - classified)}"
    assert classified - found == set(), f"listed but no longer in the schema: {sorted(classified - found)}"


def test_a_column_is_in_one_list_only():
    lists = (account_closure.DELETE, account_closure.SCRUB, set(account_closure.KEEP))
    assert sum(len(items) for items in lists) == len(account_closure.classified())


def test_the_personal_data_tables_are_deleted_not_kept():
    for table in ("patient_reports", "vitals", "medications", "notifications", "refresh_tokens", "medical_documents"):
        assert any(name == table for name, _ in account_closure.DELETE), table


def user(**fields):
    base = {"is_active": False, "deactivated_at": None, "deleted_at": None, "role": "PATIENT"}
    return SimpleNamespace(**{**base, **fields})


def test_a_recent_self_deactivation_can_come_back_and_nothing_else_can():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    recent = user(deactivated_at=now - timedelta(days=5))
    assert account_closure.can_reactivate(recent, now)
    assert account_closure.can_reactivate(
        user(deactivated_at=now - timedelta(days=account_closure.REACTIVATION_DAYS)), now
    )
    assert not account_closure.can_reactivate(user(deactivated_at=now - timedelta(days=31)), now)
    assert not account_closure.can_reactivate(user(), now)  # blocked by an administrator: no deactivated_at
    assert not account_closure.can_reactivate(user(deactivated_at=now, deleted_at=now), now)  # deleted
    assert not account_closure.can_reactivate(user(is_active=True, deactivated_at=now), now)


def test_a_naive_timestamp_is_read_as_utc():
    now = datetime(2026, 12, 10, tzinfo=UTC)
    assert account_closure.can_reactivate(user(deactivated_at=datetime(2026, 12, 1)), now)


@pytest.mark.parametrize(
    ("address", "masked"),
    [("jane.doe@example.com", "j***@example.com"), ("a@b.co", "a***@b.co"), ("nonsense", "***")],
)
def test_an_address_is_masked_in_the_notice(address, masked):
    assert account_changes.mask_email(address) == masked


def test_the_change_emails_render_with_their_link_and_hide_the_new_address_in_the_notice():
    link = "https://example.test/confirm-email-change?token=abc"
    rendered = render("email_change", {"name": "Jane", "link": link})
    assert link in rendered.text and "Confirm your new email" in rendered.subject
    asked = render("email_change_notice", {"name": "Jane", "masked": "j***@example.com"})
    assert "j***@example.com" in asked.text and "Nothing changes" in asked.text
    done = render("email_change_notice", {"name": "Jane", "masked": "j***@example.com", "done": True})
    assert "was changed to j***@example.com" in done.text
