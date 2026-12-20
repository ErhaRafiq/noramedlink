"""Profile pictures: add, replace, remove and read (rules in services/avatars.py). Identity comes only from the token."""

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from database import get_db
from dependencies import get_current_user
from models import User
from rate_limit import UPLOAD_LIMIT, limiter
from schemas import UserOut
from services import audit, avatars
from services.signup_service import user_to_out

router = APIRouter(tags=["avatars"])


@router.post("/account/avatar", response_model=UserOut)
@limiter.limit(UPLOAD_LIMIT)
async def upload_avatar(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Read at most one byte more than the limit, so a huge upload is refused without holding it all in memory.
    data = await file.read(avatars.MAX_BYTES + 1)
    avatars.save(db, current_user, data)
    audit.record(db, current_user, "account.avatar_change", target_type="user", target_id=current_user.id, commit=False)
    db.commit()
    db.refresh(current_user)
    return user_to_out(current_user)


@router.delete("/account/avatar", response_model=UserOut)
def delete_avatar(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    avatars.remove(db, current_user)
    audit.record(db, current_user, "account.avatar_remove", target_type="user", target_id=current_user.id, commit=False)
    db.commit()
    db.refresh(current_user)
    return user_to_out(current_user)


@router.get("/avatars/{user_id}")
def read_avatar(user_id: int, viewer: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owner = db.get(User, user_id)
    # One answer for "no such person", "no picture" and "not allowed", so ids cannot be probed.
    if owner is None or not avatars.can_view(db, viewer, owner):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No picture.")
    path = avatars.file_for(owner)
    if path is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No picture.")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})
