"""The patient help chat (patients only). General guidance: it is given only what the patient types.

It reads no health record, stores nothing and logs nothing (a question can hold health details). Identifiers are
removed from the text before it is used. See services/help_chat.py for the rules and the guards.
"""

from fastapi import APIRouter, Depends, Request

from dependencies import require_patient
from models import User
from rate_limit import AI_LIMIT, limiter
from schemas import HelpChatIn, HelpChatOut
from services import help_chat
from services.privacy import patient_identity_patterns, redact_identifiers

router = APIRouter(prefix="/patient/help-chat", tags=["help-chat"])


@router.post("", response_model=HelpChatOut)
@limiter.limit(AI_LIMIT)
async def ask_help_chat(request: Request, payload: HelpChatIn, patient: User = Depends(require_patient)):
    identity = patient_identity_patterns(patient)
    message = redact_identifiers(payload.message, identity)
    history = [{"role": t.role, "text": redact_identifiers(t.text, identity)} for t in payload.history]
    return HelpChatOut(**await help_chat.answer(message, history))
