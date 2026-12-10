"""A signed-in person managing their own account: change password, change sign-in email, deactivate, delete.

Identity comes only from the token. Every action asks for the current password again (a wrong one is a 400, never a
401, which would sign the browser out). The work is in services/account_changes.py and services/account_closure.py.
"""

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from database import get_db
from dependencies import get_current_user
from models import User
from rate_limit import EMAIL_LIMIT, enforce_account_limit, limiter
from schemas import ChangeEmailIn, ChangePasswordIn, CloseAccountIn, DeleteAccountIn, MessageOut
from services import account_changes, account_closure, auth_tokens
from services.account_email import email_change_link, send_account_email

router = APIRouter(prefix="/account", tags=["account"])


@router.post("/change-password", response_model=MessageOut)
def change_password(
    payload: ChangePasswordIn,
    background: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    account_changes.change_password(db, current_user, payload.current_password, payload.new_password)
    background.add_task(send_account_email, current_user.id, "password_changed", {})
    return {"message": "Your password was changed. Sign in again with the new one."}


@router.post("/change-email", response_model=MessageOut, status_code=status.HTTP_202_ACCEPTED)
@limiter.limit(EMAIL_LIMIT)
def change_email(
    request: Request,
    payload: ChangeEmailIn,
    background: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        token, address = account_changes.request_email_change(
            db, current_user, payload.current_password, str(payload.new_email)
        )
    except (auth_tokens.TooSoon, auth_tokens.TooMany) as error:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"A link was sent a moment ago. Please wait {error.retry_after} seconds before asking again.",
            headers={"Retry-After": str(error.retry_after)},
        ) from error
    background.add_task(
        send_account_email, current_user.id, "email_change", {"link": email_change_link(token)}, address
    )
    background.add_task(
        send_account_email, current_user.id, "email_change_notice", {"masked": account_changes.mask_email(address)}
    )
    return {"message": f"We sent a confirmation link to {address}. Your current email keeps working until you use it."}


def _checked(payload: CloseAccountIn, user: User, db: Session) -> None:
    enforce_account_limit("close-account", str(user.id), "10/hour")
    account_changes.require_current_password(user, payload.password)


@router.post("/deactivate", response_model=MessageOut)
def deactivate(payload: CloseAccountIn, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _checked(payload, current_user, db)
    account_closure.deactivate(db, current_user)
    return {
        "message": f"Your account is deactivated. Sign in again within {account_closure.REACTIVATION_DAYS} days to bring it back."
    }


@router.post("/delete", response_model=MessageOut)
def delete(payload: DeleteAccountIn, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _checked(payload, current_user, db)
    if payload.confirm.strip().upper() != "DELETE":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Type DELETE to confirm.")
    account_closure.delete_account(db, current_user)
    return {"message": "Your account was deleted."}
