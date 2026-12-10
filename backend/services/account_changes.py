"""Changes a signed-in person makes to how they sign in: their password and their sign-in email.

- Both ask for the current password again, so a stolen browser session cannot lock the owner out.
- A wrong current password is a 400, never a 401: the website signs a person out on 401.
- A password change signs the account out everywhere (the person signs in again with the new one).
- An email change is two steps. The request stores the new address as `pending_email` and mails a link to it; the old
  address keeps working until the link is used. Using the link makes the new address the sign-in email (confirmed,
  because the person just proved they read it), signs the account out everywhere, and tells the old address.
- Nothing here logs a password, a token or an address.
"""

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from auth import hash_password, verify_password
from models import User
from rate_limit import enforce_account_limit
from services import audit, auth_tokens, notifications, sessions
from services.signup_service import normalize_email

WRONG_PASSWORD = "That is not your current password."
EMAIL_UNAVAILABLE = "That email address cannot be used. Try another one."
LINK_USED = "This link has already been used or has expired. Start the change again from your profile."


def mask_email(address: str) -> str:
    """ "jane.doe@example.com" becomes "j***@example.com": enough to recognise, not enough to learn."""
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


def _bad_request(detail: str, code: int = status.HTTP_400_BAD_REQUEST) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def require_current_password(user: User, password: str) -> None:
    if not verify_password(password, user.hashed_password):
        raise _bad_request(WRONG_PASSWORD)


def change_password(db: Session, user: User, current_password: str, new_password: str) -> None:
    """Sets the new password and signs the account out everywhere. Commits."""
    enforce_account_limit("change-password", str(user.id), "10/hour")  # slows guessing the current password
    require_current_password(user, current_password)
    if verify_password(new_password, user.hashed_password):
        raise _bad_request("Choose a password that is different from your current one.")
    user.hashed_password = hash_password(new_password)
    sessions.revoke_all(db, user)
    notifications.password_changed(db, user.id)
    audit.record(db, user, "account.password_change", target_type="user", target_id=user.id, commit=False)
    db.commit()


def request_email_change(db: Session, user: User, current_password: str, new_email: str) -> tuple[str, str]:
    """Stores the new address as pending and returns (link token, new address). Commits.
    Raises auth_tokens.TooSoon or TooMany when links are asked for too often."""
    enforce_account_limit("change-email", str(user.id), "10/hour")
    require_current_password(user, current_password)
    address = normalize_email(new_email)
    if address == user.email:
        raise _bad_request("That is already your sign-in email.")
    if db.query(User.id).filter(User.email == address).first() is not None:
        raise _bad_request(EMAIL_UNAVAILABLE)  # the same answer whoever owns it, so it does not list accounts
    user.pending_email = address
    try:
        token = auth_tokens.issue(db, user, auth_tokens.CHANGE_EMAIL)
    except (auth_tokens.TooSoon, auth_tokens.TooMany):
        db.rollback()
        raise
    db.commit()
    return token, address


def confirm_email_change(db: Session, token: str) -> tuple[User, str]:
    """Uses the link: the pending address becomes the sign-in email. Returns (user, the old address). Commits."""
    user = auth_tokens.consume_link(db, auth_tokens.CHANGE_EMAIL, token)
    if user is None or not user.pending_email or not user.is_active:
        raise _bad_request(LINK_USED)
    new_address = user.pending_email
    if db.query(User.id).filter(User.email == new_address, User.id != user.id).first() is not None:
        user.pending_email = None
        db.commit()
        raise _bad_request("Another account now uses that address. Start the change again with a different one.")
    old_address = user.email
    user.email = new_address
    user.pending_email = None
    user.is_email_verified = True  # the link reached this inbox
    sessions.revoke_all(db, user)  # the email is the sign-in name: everyone signs in again with the new one
    notifications.email_changed(db, user.id)
    audit.record(db, user, "account.email_change", target_type="user", target_id=user.id, commit=False)
    db.commit()
    return user, old_address
