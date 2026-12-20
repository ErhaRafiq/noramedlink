"""Profile picture rules: what is accepted, what comes out, and who may look at one."""

import io
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from PIL import Image

from services import avatars


def _image(fmt: str, size=(640, 480), color=(200, 30, 90)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, format=fmt)
    return out.getvalue()


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_accepted_formats_become_a_square_jpeg(fmt):
    result = avatars.process_image(_image(fmt))
    with Image.open(io.BytesIO(result)) as image:
        assert image.format == "JPEG"
        assert image.size == (avatars.SIZE, avatars.SIZE)
        assert not image.getexif()  # no metadata is kept


def test_exif_location_is_not_kept():
    source = Image.new("RGB", (300, 300), (10, 10, 10))
    exif = Image.Exif()
    exif[0x8825] = {1: "N"}  # a GPS block
    out = io.BytesIO()
    source.save(out, format="JPEG", exif=exif)
    with Image.open(io.BytesIO(avatars.process_image(out.getvalue()))) as image:
        assert 0x8825 not in image.getexif()


@pytest.mark.parametrize(
    "data,fragment",
    [
        pytest.param(b"", "Choose a picture", id="empty"),
        pytest.param(b"not a picture at all", "not a picture", id="text"),
        pytest.param(b"%PDF-1.4 fake", "not a picture", id="pdf"),
        pytest.param(b"x" * (avatars.MAX_BYTES + 1), "too large", id="over-2mb"),
    ],
)
def test_bad_uploads_are_refused(data, fragment):
    with pytest.raises(HTTPException) as caught:
        avatars.process_image(data)
    assert caught.value.status_code == 422
    assert fragment in caught.value.detail


def test_gif_is_refused():
    with pytest.raises(HTTPException) as caught:
        avatars.process_image(_image("GIF"))
    assert caught.value.status_code == 422


def test_avatar_url_changes_with_the_picture_and_is_empty_without_one():
    from datetime import UTC, datetime

    bare = SimpleNamespace(id=5, avatar_path=None, avatar_updated_at=None)
    assert avatars.avatar_url(bare) is None
    first = SimpleNamespace(id=5, avatar_path="5/avatar/avatar.jpg", avatar_updated_at=datetime(2026, 1, 1, tzinfo=UTC))
    second = SimpleNamespace(
        id=5, avatar_path="5/avatar/avatar.jpg", avatar_updated_at=datetime(2026, 1, 2, tzinfo=UTC)
    )
    assert avatars.avatar_url(first).startswith("avatars/5?v=")
    assert avatars.avatar_url(first) != avatars.avatar_url(second)


def _user(uid, role, **extra):
    return SimpleNamespace(id=uid, role=role, is_active=True, doctor_profile=None, **extra)


def test_who_may_view(monkeypatch):
    approved = SimpleNamespace(verification_status="approved")
    pending = SimpleNamespace(verification_status="pending")
    patient, other_patient, admin = _user(1, "PATIENT"), _user(2, "PATIENT"), _user(3, "ADMIN")
    doctor = _user(10, "DOCTOR")
    doctor.doctor_profile = approved
    unapproved = _user(11, "DOCTOR")
    unapproved.doctor_profile = pending
    monkeypatch.setattr(
        avatars, "has_active_grant", lambda db, doctor_id, patient_id: (doctor_id, patient_id) == (10, 1)
    )

    assert avatars.can_view(None, patient, patient)  # their own
    assert avatars.can_view(None, admin, patient)
    assert avatars.can_view(None, patient, doctor)  # an approved doctor, to any patient
    assert not avatars.can_view(None, patient, unapproved)  # not before an administrator approved them
    assert not avatars.can_view(None, other_patient, patient)  # patients never see each other
    assert avatars.can_view(None, doctor, patient)  # with an active grant
    assert not avatars.can_view(None, doctor, other_patient)  # without one
    assert not avatars.can_view(None, doctor, unapproved)  # doctors do not see each other's pictures
