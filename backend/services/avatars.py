"""Profile pictures.

A person uploads a JPG, PNG, WebP or HEIC photo; it is re-encoded to a 256 px square JPEG (which also drops any
location data in the original) and kept under `<uploads>/<user id>/avatar/`, a folder the report-file route never
serves. `GET /avatars/{user_id}` is the only way to read one, and `can_view` decides who may:

* the person themself and administrators;
* a patient: the picture of an active doctor an administrator approved (the doctors they search and book);
* a doctor: the picture of a patient who gave them an active access grant.

Nobody else, so a stranger cannot fetch a picture by guessing an id.
"""

from __future__ import annotations

import io
from datetime import UTC, datetime
from pathlib import Path

import pillow_heif
from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from models import User
from services.dashboard_access import has_active_grant
from services.file_service import get_upload_root, sanitize_path_segment

pillow_heif.register_heif_opener()

MAX_BYTES = 2 * 1024 * 1024
SIZE = 256
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP", "HEIF"}
VERIFIED_DOCTOR_STATUS = "approved"


def _folder(user_id: int) -> Path:
    return get_upload_root() / sanitize_path_segment(str(user_id)) / "avatar"


def relative_path(user_id: int) -> str:
    return f"{sanitize_path_segment(str(user_id))}/avatar/avatar.jpg"


def avatar_url(user: User) -> str | None:
    """A link relative to the API base, with the change time so a new picture is not hidden by the browser cache."""
    if not user.avatar_path or user.avatar_updated_at is None:
        return None
    return f"avatars/{user.id}?v={int(user.avatar_updated_at.timestamp())}"


def process_image(data: bytes) -> bytes:
    """Validate and re-encode: a square JPEG of SIZE x SIZE. Raises 422 for anything that is not a picture."""
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a picture to upload.")
    if len(data) > MAX_BYTES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That picture is too large. Choose one under 2 MB.")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            if probe.format not in ALLOWED_FORMATS:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use a JPG, PNG, WebP or HEIC picture.")
            if probe.width * probe.height > 40_000_000:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That picture is too large.")
            image = ImageOps.exif_transpose(probe)
            image = image.convert("RGB")
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That file is not a picture we can read.") from None
    image = ImageOps.fit(image, (SIZE, SIZE), method=Image.Resampling.LANCZOS, centering=(0.5, 0.4))
    out = io.BytesIO()
    image.save(out, format="JPEG", quality=85, optimize=True)  # no exif is written
    return out.getvalue()


def save(db: Session, user: User, data: bytes) -> None:
    jpeg = process_image(data)
    folder = _folder(user.id)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "avatar.jpg").write_bytes(jpeg)
    user.avatar_path = relative_path(user.id)
    user.avatar_updated_at = datetime.now(UTC)
    db.flush()


def remove(db: Session, user: User) -> None:
    (_folder(user.id) / "avatar.jpg").unlink(missing_ok=True)
    user.avatar_path = None
    user.avatar_updated_at = None
    db.flush()


def file_for(owner: User) -> Path | None:
    if not owner.avatar_path:
        return None
    path = get_upload_root() / owner.avatar_path
    return path if path.is_file() else None


def can_view(db: Session, viewer: User, owner: User) -> bool:
    if viewer.id == owner.id:
        return True
    viewer_role = viewer.role.lower()
    owner_role = owner.role.lower()
    if viewer_role == "admin":
        return True
    if viewer_role == "patient" and owner_role == "doctor":
        profile = owner.doctor_profile
        return bool(
            owner.is_active and profile and (profile.verification_status or "").lower() == VERIFIED_DOCTOR_STATUS
        )
    if viewer_role == "doctor" and owner_role == "patient":
        return has_active_grant(db, viewer.id, owner.id)
    return False
