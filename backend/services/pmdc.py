"""PMDC registration numbers: the format check at signup and the check against the PMDC public register.

What was verified (read from pmdc.pk, not assumed): the register's search is a free, open POST to
`hospitals-inspections.pmdc.pk/api/DRC/GetData` with `RegistrationNo`; it answers `{status, data: [{RegistrationNo,
Name, FatherName, Status}], message}`. It matches the number exactly in the form `digits-SUFFIX`: "12345P",
"12345/P" and "12345" find nothing. PMDC publishes no format document, so the forms were found by asking the register
itself (October 2026): the suffix is one of P, N, S, B, D, F or AJK (for example 1815-AJK, 12345-P, 100000-P), and
the digits run from 1 to 6 on the numbers found (up to 7 are accepted). Other letters ("1815-K", "1815-A") and a
number of 7 digits found nothing. The suffix list is the one place to extend if PMDC adds a region.
A second, live-confirmed form (December 2026) has a sub-number before the ending, `digits-digits-SUFFIX`
(for example 905733-01-M, confirmed ACTIVE on the register); the sub-number's own leading zero matters to the
register's exact match, so it is kept as typed rather than normalized like the leading number.
Status values seen: `ACTIVE` and `In Active`.

Rules (the register is public data, but we are a guest on it):
- Only the registration number is sent. Nothing about the doctor or any patient.
- Only an administrator triggers a check (and approval does one best-effort), never signup, never a patient.
- A check never blocks anything. A doctor can be approved and active without being PMDC verified; a verified
  one gets a badge. `pmdc_verified` is true only for: found, ACTIVE, and the register's name matches the
  doctor's name, or an administrator's written decision.
- If the register cannot be reached nothing is changed and nobody is told "not verified".
- No medical text, no number in the logs.
"""

import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx
from rapidfuzz import fuzz
from sqlalchemy.orm import Session

from config import settings
from models import DoctorProfile, User
from schemas import PmdcStatusOut
from services import audit, notifications

log = logging.getLogger("nora.pmdc")

EXAMPLE = "12345-P"
# The endings the register has numbers under: P Punjab, N, S Sindh, B Balochistan, D dental, F, M, and AJK.
SUFFIXES = ("AJK", "B", "D", "F", "M", "N", "P", "S")
FORMAT_HELP = (
    "Enter the registration number as it is printed on your PMDC certificate: digits, a dash and the ending "
    f"({', '.join(SUFFIXES)}), for example {EXAMPLE} or 1815-AJK. Some certificates add a second number before "
    "the ending, for example 905733-01-M; enter that exactly as printed too."
)
# Numbers from 9,900,000 up (7 digits, none of which the register has) are reserved for the demo accounts that
# scripts/demo_dataset.py creates; no real signup may use one, and the register is never asked about one.
DEMO_RESERVED_FROM = 9_900_000
DEMO_RESERVED_HELP = (
    "That number is in the range reserved for demo accounts, so it cannot be used to sign up. "
    "Enter the number printed on your PMDC certificate."
)
REGISTER_URL = "https://pmdc.pk/"  # the human page: "Search for Any Doctor ... by Registration Number"

# Words people put in front of the number.
_PREFIX = re.compile(r"^(?:(?:PM\s*&\s*DC|PM\s*AND\s*DC|PMDC|PMC|REGISTRATION|REGD?|NUMBER|NO|NUM|ID)\b[\s.:#/\-]*)+")
# Main number, an optional sub-number (905733-01-M), then the letter ending. ASCII digits only.
_NUMBER = re.compile(r"^([0-9]{1,7})(?:[-/\s]([0-9]{1,3}))?\s*[-/\s]?\s*([A-Z]{1,3})$")
_DASHES = str.maketrans({"‐": "-", "‑": "-", "‒": "-", "–": "-", "—": "-", "−": "-"})


def normalize_registration(raw: str | None) -> str | None:
    """The number in the form the register searches on ("12345-P", "1815-AJK", "905733-01-M"), or None when it
    does not fit.

    Accepts the usual ways of writing it: any case, spaces, "12345P", "12345/P", "12345 - p", a leading
    "PMDC", "PM&DC", "PMC", "Reg No." and the like. The leading number's own leading zeros are dropped, as the
    register has none there; a sub-number before the ending (905733-01-M) is kept exactly as typed, because its
    own leading zero is part of the register's exact match.
    """
    text = " ".join((raw or "").translate(_DASHES).upper().split())
    text = _PREFIX.sub("", text).strip(" .:#")
    match = _NUMBER.match(text)
    if not match:
        return None
    sub_number, suffix = match.group(2), match.group(3)
    number = int(match.group(1))  # the register has no leading zeros on the leading number
    if suffix not in SUFFIXES or number < 1 or number > 9_999_999:  # checked after the zeros go: idempotent
        return None
    return f"{number}-{sub_number}-{suffix}" if sub_number else f"{number}-{suffix}"


def is_reserved_for_demo(raw: str | None) -> bool:
    """True for a registration number in the range reserved for demo accounts (digits 9,900,000 and above)."""
    normalized = normalize_registration(raw)
    return normalized is not None and int(normalized.split("-")[0]) >= DEMO_RESERVED_FROM


class PmdcError(Exception):
    """Base for the two ways a lookup can not give an answer."""


class PmdcDisabled(PmdcError):
    """The lookup is switched off on this server (PMDC_LOOKUP_ENABLED, or a test run)."""


class PmdcUnavailable(PmdcError):
    """The register did not answer properly (down, slow, or an unexpected reply)."""


@dataclass(frozen=True)
class PmdcRecord:
    registration_no: str
    name: str
    status: str  # as the register words it: "ACTIVE", "In Active"


def lookup(registration_no: str, post: Callable[..., httpx.Response] = httpx.post) -> PmdcRecord | None:
    """The register's entry for this exact number, or None when it lists nobody under it."""
    if not settings.pmdc_lookup_enabled:
        raise PmdcDisabled
    try:
        response = post(
            settings.pmdc_lookup_url,
            data={"RegistrationNo": registration_no, "Name": "", "FatherName": ""},
            headers={"User-Agent": "NoraMedLink academic prototype (doctor verification)"},
            timeout=settings.pmdc_lookup_timeout,
            follow_redirects=False,
        )
        if response.status_code != 200:
            raise PmdcUnavailable
        body = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise PmdcUnavailable from exc
    if not isinstance(body, dict) or body.get("status") is not True or not isinstance(body.get("data") or [], list):
        raise PmdcUnavailable
    for row in body.get("data") or []:
        if isinstance(row, dict) and normalize_registration(str(row.get("RegistrationNo", ""))) == registration_no:
            return PmdcRecord(
                registration_no=registration_no,
                name=" ".join(str(row.get("Name") or "").split())[:160],
                status=" ".join(str(row.get("Status") or "").split())[:40],
            )
    return None


_TITLES = {"dr", "doctor", "prof", "professor", "mr", "mrs", "ms", "miss", "syed", "sayyed"}


# Spellings of the commonest names that differ between a certificate and a sign-up form.
_ALIASES = {
    "mohammad": "muhammad", "mohammed": "muhammad", "muhammed": "muhammad", "mohd": "muhammad", "md": "muhammad",
    "mohamed": "muhammad", "ahmed": "ahmad",
}  # fmt: skip


def _name_tokens(name: str) -> list[str]:
    cleaned = re.sub(r"[^a-z\s]", " ", (name or "").lower())
    return [_ALIASES.get(t, t) for t in cleaned.split() if t not in _TITLES]


def names_match(register_name: str, doctor_name: str) -> bool:
    """Whether the register's name is the doctor's name, allowing spelling differences and a missing middle name.

    Every word of the shorter name must have a counterpart (about 88% alike) in the longer one, and at least two
    words must match unless a name has only one. The registration number is already unique, so this only guards
    against a typo or a borrowed number; it is not an identity check, and an administrator can decide by hand."""
    a, b = _name_tokens(register_name), _name_tokens(doctor_name)
    if not a or not b:
        return False
    short, long_ = (a, b) if len(a) <= len(b) else (b, a)
    matched = 0
    for token in short:
        if any(fuzz.ratio(token, other) >= 88 for other in long_):
            matched += 1
    return matched == len(short) and (matched >= 2 or (len(short) == 1 and len(long_) == 1))


OUTCOMES = {
    "verified": "The register lists this number as ACTIVE under the doctor's name.",
    "inactive": "The register lists this number, but not as ACTIVE.",
    "name_mismatch": "The register lists this number under a different name.",
    "not_found": "The register does not list this number.",
    "format_invalid": "The number is not in a form the register can search (digits, a dash and a letter, like 12345-P).",
    "manual": "An administrator decided by hand.",
    "demo": "Demo doctor: the verification was simulated by the demo seed and never checked on the register.",
}


def check_doctor(
    profile: DoctorProfile,
    doctor_name: str,
    checked_by_id: int | None,
    lookup_fn: Callable[[str], PmdcRecord | None] = lookup,
) -> str:
    """Ask the register about the doctor's number and record the answer. Returns the outcome.

    Raises PmdcDisabled or PmdcUnavailable without touching the profile. The caller commits.
    A demo doctor is never looked up: the register is not asked about a made-up number."""
    if profile.is_demo:
        profile.pmdc_outcome = "demo"
        profile.pmdc_verified = True
        profile.pmdc_source = profile.pmdc_source or "demo seed"
        profile.pmdc_checked_at = profile.pmdc_checked_at or datetime.now(UTC)
        return "demo"
    number = normalize_registration(profile.pmdc_number)
    if number is None:
        record, outcome = None, "format_invalid"
    else:
        record = lookup_fn(number)  # may raise: then nothing below runs
        if record is None:
            outcome = "not_found"
        elif record.status.strip().lower() != "active":
            outcome = "inactive"
        elif not names_match(record.name, doctor_name):
            outcome = "name_mismatch"
        else:
            outcome = "verified"
    profile.pmdc_outcome = outcome
    profile.pmdc_verified = outcome == "verified"
    profile.pmdc_checked_at = datetime.now(UTC)
    profile.pmdc_checked_by_id = checked_by_id
    profile.pmdc_register_name = record.name if record else None
    profile.pmdc_register_status = record.status if record else None
    profile.pmdc_note = None
    profile.pmdc_source = "register"
    log.info("PMDC check finished: %s", outcome)
    return outcome


def set_by_hand(profile: DoctorProfile, verified: bool, note: str, admin_id: int) -> None:
    """An administrator's own decision (for example after checking pmdc.pk themselves), with the reason."""
    profile.pmdc_verified = verified
    profile.pmdc_outcome = "manual"
    profile.pmdc_checked_at = datetime.now(UTC)
    profile.pmdc_checked_by_id = admin_id
    profile.pmdc_note = note.strip()[:300]
    profile.pmdc_source = "admin"


def status_out(profile: DoctorProfile, names: dict[int, str] | None = None) -> PmdcStatusOut:
    """What an administrator sees: the number, whether it can be searched, and the last result."""
    searchable = normalize_registration(profile.pmdc_number)
    if profile.is_demo:
        message = OUTCOMES["demo"]
    elif profile.pmdc_checked_at is None:
        message = "Not checked yet."
    elif profile.pmdc_outcome == "manual":
        message = f"An administrator decided by hand: {profile.pmdc_note or 'no note'}"
    else:
        message = OUTCOMES.get(profile.pmdc_outcome or "", "Checked.")
    return PmdcStatusOut(
        number=profile.pmdc_number,
        searchable=searchable,
        format_ok=searchable is not None,
        verified=profile.pmdc_verified,
        outcome=profile.pmdc_outcome,
        message=message,
        register_name=profile.pmdc_register_name,
        register_status=profile.pmdc_register_status,
        checked_at=profile.pmdc_checked_at,
        checked_by_name=(names or {}).get(profile.pmdc_checked_by_id) if profile.pmdc_checked_by_id else None,
        note=profile.pmdc_note,
        demo=profile.is_demo,
        source=profile.pmdc_source,
    )


def run_check(db: Session, profile: DoctorProfile, admin: User) -> str:
    """check_doctor for the doctor's account, written to the audit log and committed. Raises as check_doctor does."""
    doctor = db.get(User, profile.user_id)
    was_verified = profile.pmdc_verified
    outcome = check_doctor(profile, doctor.full_name if doctor else "", admin.id)
    if profile.pmdc_verified != was_verified:
        notifications.doctor_pmdc_changed(db, profile.user_id, profile.pmdc_verified)
    audit.record(
        db, admin, "admin.pmdc_check", target_type="doctor_profile", target_id=profile.id, detail=outcome, commit=False
    )
    db.commit()
    db.refresh(profile)
    return outcome
