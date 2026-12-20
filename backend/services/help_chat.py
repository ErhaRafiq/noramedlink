"""The patient help chat: how to use Nora MedLink, and general health information in everyday words.

What it is not: it never reads the patient's records (the router passes it nothing but the typed message and the
earlier turns), never diagnoses, never gives a dose or says a medicine is safe, and never changes a safety status.
Order of decisions, each one fixed by rules before any AI is asked:

1. warning signs in the message -> the 1122 notice and nothing else;
2. a question about a dose, a medicine being safe, or "do I have ...?" -> a fixed answer that sends the person to
   a doctor or to the medication check;
3. a question about using the app -> a fixed answer with a link;
4. any other general health question -> an AI answer, if a key is set and the answer passes the guards below,
   otherwise a fixed answer that points to the doctor search.

Identifiers (names, phone numbers, CNIC) are removed from the message before anything leaves the server.
"""

import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass

from services.ai_client import AiResult, generate_text
from services.symptom_checker import EMERGENCY_NOTICE, red_flags

MACHINE_NOTE = (
    "AI-generated, advisory, verify with a clinician. This chat does not see your health records and cannot "
    "diagnose or prescribe."
)
MAX_MESSAGE = 1000
MAX_HISTORY = 8
MAX_ANSWER = 1500

EMERGENCY_ANSWER = f"Some of the words you used can be signs of an emergency. Please do not wait for an answer here. {EMERGENCY_NOTICE}"
MEDICINE_ANSWER = (
    "I cannot tell you how much of a medicine to take, or whether a medicine is safe for you. That depends on your "
    "age, weight, other medicines and health history, which only your doctor or pharmacist can check. If you have "
    "added your medicines to the app, the medication check on your dashboard can flag possible problems for your "
    "doctor to review."
)
DIAGNOSIS_ANSWER = (
    "I cannot tell you what is wrong or whether you have a particular illness. A doctor needs to ask you questions "
    "and may need to examine you or run tests. The app can suggest which kind of specialist to see for your symptoms, "
    "and you can book a visit."
)
FALLBACK_ANSWER = (
    "I can help you use the app, and I can give general health information in everyday words. I could not answer "
    "that one right now. For a health concern, the safest step is to talk to a doctor: you can find one in the app."
)


@dataclass(frozen=True)
class Link:
    label: str
    href: str


@dataclass(frozen=True)
class Topic:
    id: str
    words: tuple[str, ...]
    answer: str
    links: tuple[Link, ...]


DOCTORS = Link("Find a doctor", "/doctors")
SPECIALIST = Link("Recommend a specialist", "/symptoms")
TOPICS: tuple[Topic, ...] = (
    Topic(
        "book",
        ("book", "appointment", "reserve", "schedule a visit"),
        "To book a visit, open Find a doctor, choose a doctor, pick a time and a visit type (clinic, online or home), "
        "and pay the doctor's fee on the secure Stripe page. You get a confirmation by email and a reminder before "
        "the visit. You can move or cancel an appointment from the same page.",
        (DOCTORS,),
    ),
    Topic(
        "specialist",
        ("which doctor", "which specialist", "what kind of doctor", "what type of doctor", "recommend a specialist"),
        "If you are not sure which kind of doctor to see, open Recommend a specialist, describe how you feel in a few "
        "words, and the app suggests specialists. It is guidance only, not a diagnosis.",
        (SPECIALIST, DOCTORS),
    ),
    Topic(
        "reports",
        ("upload", "report", "lab result", "lab test", "scan", "summarize", "summary", "prescription photo"),
        "Open your dashboard and choose Reports to upload a lab report, a prescription or a scan (a photo or a PDF). "
        "The app reads it, and shows what each result usually means in everyday words. Anything the app was not sure "
        "it read correctly is marked so you can check it against the original. Only you, and doctors you have "
        "given access, can see your reports.",
        (Link("Summarize a report", "/summarize"), Link("Open my dashboard", "/dashboard/patient")),
    ),
    Topic(
        "home_visit",
        ("home visit", "doctor at home", "come to my house", "doctor come home", "visit me at home"),
        "A home visit is for problems that are not emergencies. The app first asks a few safety questions. If any "
        "answer points to an emergency it tells you to call 1122 instead. Otherwise you can ask for the best-matched "
        "doctor, or choose one yourself. A doctor appears only after they really accept.",
        (Link("Request a home visit", "/emergency"),),
    ),
    Topic(
        "payments",
        ("pay", "payment", "refund", "stripe", "card", "fee", "receipt"),
        "Appointments are paid on Stripe's secure page at the doctor's consultation fee. An appointment is marked paid "
        "only when Stripe confirms the payment. You can see your payments on the Payments page.",
        (Link("My payments", "/payments"),),
    ),
    Topic(
        "access",
        ("who can see", "share my records", "give access", "access code", "privacy", "my data", "my records"),
        "Your records are private. A doctor can see them only while you have given that doctor access, using a "
        "one-time code from your dashboard, and you can end access at any time. Every time someone views your "
        "information it is recorded.",
        (Link("Open my dashboard", "/dashboard/patient"),),
    ),
    Topic(
        "medicines",
        ("medicine reminder", "medication reminder", "remind me to take", "my medicines", "my medications"),
        "On your dashboard you can list your medicines and set reminders. The app can also compare your medicines "
        "and flag possible interactions for your doctor to review. It never replaces your doctor's or pharmacist's advice.",
        (Link("Open my dashboard", "/dashboard/patient"),),
    ),
    Topic(
        "cycle",
        ("period", "cycle tracking", "cycle tracker", "ovulation"),
        "If it is available for your account, Cycle tracking lets you log your periods and see predictions and "
        "gentle notes. It is private by default: a doctor sees a summary only if you switch sharing on.",
        (Link("Cycle tracking", "/dashboard/patient/cycle"),),
    ),
    Topic(
        "account",
        ("password", "profile picture", "my photo", "change my email", "delete my account", "deactivate", "my profile"),
        "Open My profile to change your details, add a profile picture, change your password or email, or close your "
        "account.",
        (Link("My profile", "/profile"),),
    ),
)

_MEDICINE = re.compile(
    r"\b(dose|dosage|how (much|many)\b.{0,40}\b(take|tablets?|pills?|mg|ml|capsules?)|can i (take|mix|combine|drink)|"
    r"should i (take|stop|start|skip)|is it (safe|ok|okay) to (take|use|drink|mix|combine)|safe (to|with)|"
    r"overdose|stop (taking|my))\b",
    re.I,
)
_DIAGNOSIS = re.compile(
    r"\b(do i have|have i got|am i (sick|ill|dying|pregnant)|what('s| is) (wrong with me|my (disease|illness|condition))|"
    r"diagnose me|is it (cancer|diabetes|serious)|what disease)\b",
    re.I,
)
# Never allowed in an AI answer: a diagnosis, a dose, "take/stop", "safe", "normal", claiming to be a clinician.
_BANNED = re.compile(
    r"(\byou (have|are suffering from|suffer from|probably have|likely have)\b|\bdiagnos(ed|is)\b|"
    r"\byou should (take|stop|start|skip)\b|\btake \d|\b\d+\s?(mg|ml|mcg|g|tablets?|capsules?|pills?)\b|"
    r"\bprescri(be|bed|ption for you)\b|\bas a (doctor|physician|medical)\b|\bi am a (doctor|physician)\b|"
    r"\bis (completely |perfectly )?safe\b|\bsee your (records|history|reports)\b|\bi (can )?see your\b)",
    re.I,
)

AI_INSTRUCTIONS = (
    "You are the help assistant inside Nora MedLink, a healthcare app in Pakistan, talking to a patient. "
    "Give general health information and everyday health advice in short, plain words (about 6th-grade reading "
    "level), at most 120 words. Rules you must follow: you do not know anything about this person's health, "
    "records or medicines; never diagnose; never say what illness someone has or probably has; never give a "
    "medicine name with a dose, never tell anyone to start, stop or change a medicine, and never say a medicine "
    "or food is safe for them; never claim to be a doctor. For anything that depends on the person's own "
    "situation, say that a doctor needs to check, and suggest booking one in the app. If the question is not "
    "about health or using the app, politely say you can only help with those. Do not use markdown headings or lists "
    "longer than four items. Do not make promises about features of the app; if unsure how the app works, say so."
)

Generate = Callable[[str, str], Awaitable[AiResult]]


def _topic_for(message: str) -> Topic | None:
    text = message.lower()
    best: tuple[int, Topic] | None = None
    for topic in TOPICS:
        score = sum(len(w) for w in topic.words if w in text)
        if score and (best is None or score > best[0]):
            best = (score, topic)
    return best[1] if best else None


def _reply(answer: str, source: str, *, emergency: bool = False, links: tuple[Link, ...] = ()) -> dict:
    return {
        "answer": answer,
        "source": source,
        "emergency": emergency,
        "suggestions": [{"label": link.label, "href": link.href} for link in links],
        "disclaimer": MACHINE_NOTE,
    }


async def answer(message: str, history: list[dict[str, str]] | None = None, generate: Generate = generate_text) -> dict:
    """One reply. `message` and `history` must already have identifiers removed (the router does it)."""
    if red_flags(message):
        return _reply(EMERGENCY_ANSWER, "rules", emergency=True)
    if _DIAGNOSIS.search(message):
        return _reply(DIAGNOSIS_ANSWER, "rules", links=(SPECIALIST, DOCTORS))
    if _MEDICINE.search(message):
        return _reply(MEDICINE_ANSWER, "rules", links=(Link("Open my dashboard", "/dashboard/patient"), DOCTORS))
    topic = _topic_for(message)
    if topic:
        return _reply(topic.answer, "rules", links=topic.links)

    turns = "\n".join(f"{t['role']}: {t['text'][:MAX_MESSAGE]}" for t in (history or [])[-MAX_HISTORY:])
    prompt = (f"The conversation so far:\n{turns}\n\n" if turns else "") + f"The patient asks: {message[:MAX_MESSAGE]}"
    result = await generate(AI_INSTRUCTIONS, prompt)
    text = (result.text or "").strip()
    if not text or len(text) > MAX_ANSWER or _BANNED.search(text) or red_flags(text):
        return _reply(FALLBACK_ANSWER, "rules", links=(DOCTORS, SPECIALIST))
    return _reply(text, result.provider or "ai", links=(DOCTORS,))
