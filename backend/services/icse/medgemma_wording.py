"""MedGemma's wording of the summary's "Key findings" paragraph (ICSE FE-2), and the checks it must pass.

The model only rewords facts the rules already put in the summary. It never sees report titles, raw report text or the
patient's identity (identifiers are removed from the facts first), and it never sets or changes a flag or a severity.
Its paragraph is used only if every check below passes; otherwise the rule-built sentence stays and the reason is
stored with the summary. Checks, each with a code:

  cut_off           the model was stopped before it finished (or the text ends mid-sentence)
  notes             notes, a word count, a checklist or a chat preface ("Here is...")
  format            a list, a heading, markdown or line breaks
  copies_facts      the facts copied almost word for word instead of written as one paragraph
  invented_numbers  a number that is not in the facts (services/ai_guard.py: the rule-built sentence is kept)
  unlisted_names    a test, condition or medicine named that is not in the facts (a model that invents a finding has no number to catch)
  severity_changed  a finding made more serious ("high-risk", "urgent") or softer ("mild", "reassuring") than the facts say
  banned_words      a word the rules never allow: "normal", "safe", a diagnosis, advice
  too_long, too_short
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from typing import Any

from services import knowledge, medgemma_client
from services.ai_guard import numbers_not_in_source
from services.icse.wording import INSTRUCTIONS as _V1_INSTRUCTIONS
from services.icse.wording import MAX_WORDS as V1_MAX_WORDS
from services.icse.wording import facts
from services.privacy import redact_identifiers

MAX_WORDS = 70
LONGEST = int(V1_MAX_WORDS * 1.5)  # the same limit the earlier AI wording used (120 words)
SHORTEST = 8
COPY_LIMIT = 0.65  # share of the paragraph's 4-word runs that appear in the facts
SENTENCE_COPY = 0.75  # a sentence this similar to one fact line counts as a copy of it
COPIED_SENTENCES = 0.5  # the share of sentences (at least 3) that are copies for the paragraph to be rejected

INSTRUCTIONS_V2 = (
    "You write the 'Key findings' paragraph of a clinical summary for a physician who has under a minute to read it.\n"
    "Rules:\n"
    "- Use only the facts given in the last message. Do not add values, dates, diagnoses or advice. Keep every number exactly as written.\n"
    "- Most serious findings first. Never soften a severity. Conditions are 'mentioned in reports', not confirmed diagnoses.\n"
    "- Do not copy the facts line by line: join related findings into a few flowing sentences and give each value once.\n"
    "- Do not use the words normal, safe or healthy, and do not recommend anything.\n"
    f"Output: one paragraph of plain clinical English, at most {MAX_WORDS} words, with no heading, no list, no markdown, "
    "no notes, no word count and no checklist. Write only the paragraph, then stop.\n"
    "An earlier exchange shows the style with made-up data. It is only an example of wording: never use its values, "
    "its names or its findings; use only the facts in the last message."
)
# The example is given as an earlier exchange (facts, then the answer), not inside the instructions: a 4B model that sees an
# example inside the instructions copies its values into the answer (seen in the first benchmark run).
EXAMPLE_FACTS = (
    "- [HIGH_RISK] Potassium 6.1 mmol/L is over 5.1 mmol/L. For physician review.\n"
    "- [CAUTION] Hemoglobin has fallen from 13.8 g/dL to 11.2 g/dL, a change of 2.6 g/dL (19%). For physician review.\n"
    "- Conditions mentioned in reports: asthma (long-term)\n"
    "- Medicines listed: salbutamol, metformin"
)
EXAMPLE_PARAGRAPH = (
    "Potassium is high at 6.1 mmol/L and is the finding to review first. Hemoglobin has also fallen from 13.8 to 11.2 g/dL "
    "(19%). Asthma is mentioned in the reports as a long-term condition, and salbutamol and metformin are listed medicines."
)


@dataclass(frozen=True)
class Prompt:
    """The instructions, and the earlier (facts, answer) exchanges shown to the model before the real facts."""

    instructions: str
    examples: tuple[tuple[str, str], ...] = ()


PROMPT_V1 = Prompt(_V1_INSTRUCTIONS)  # the earlier wording: instructions only
PROMPT_V2 = Prompt(INSTRUCTIONS_V2, ((f"Facts:\n{EXAMPLE_FACTS}", EXAMPLE_PARAGRAPH),))
PROMPTS = {"v1": PROMPT_V1, "v2": PROMPT_V2}
INSTRUCTIONS = INSTRUCTIONS_V2
INSTRUCTIONS_V1 = _V1_INSTRUCTIONS  # kept so the benchmark can compare before and after

MESSAGES = {
    "cut_off": "the AI wording was cut off before it ended",
    "notes": "the AI wording included notes, a word count or a checklist",
    "format": "the AI wording used a list, a heading or other formatting",
    "copies_facts": "the AI wording copied the facts line by line instead of writing a paragraph",
    "invented_numbers": "the AI wording used numbers that are not in the summary",
    "unlisted_names": "the AI wording named a test, condition or medicine that is not in the summary",
    "severity_changed": "the AI wording made a finding sound more or less serious than the rules rated it",
    "banned_words": "the AI wording used a word the rules do not allow (such as normal or safe) or gave advice",
    "too_long": "the AI wording was too long",
    "too_short": "the AI wording was too short",
}

_NOTES = re.compile(
    r"(?i)\b(?:word count|character count|constraint|checklist|notes?\s*:|here is|here's|sure[,!]|paragraph\s*:|"
    r"as an ai|i cannot|i can't|\d+\s+words?\b|\(\d+\s+words?\))"
)
_FORMAT = re.compile(r"(?m)^\s*(?:[-*•]|\d+[.)])\s+|\*\*|__|^#{1,6}\s|`")
_BANNED = re.compile(
    r"(?i)\b(?:normal|safe|safely|healthy|diagnosed with|diagnosis of|you have|recommend(?:ed|s|ation)?|prescrib\w*|"
    r"should (?:start|stop|take|avoid)|nothing to worry|rule[sd]? out|no concern)\b"
)
_MORE_SEVERE = re.compile(
    r"(?i)\b(?:high[- ]risk|urgent(?:ly)?|critical(?:ly)?|severe(?:ly)?|dangerous|life[- ]threatening|serious(?:ly)?)\b"
)
_LESS_SEVERE = re.compile(
    r"(?i)\b(?:mild(?:ly)?|minor|slight(?:ly)?|reassuring|unremarkable|insignificant|not concerning|nothing serious)\b"
)
_TAG = re.compile(r"^\s*-\s*\[\w+\]\s*")
_LABEL = re.compile(r"(?i)^\s*(?:key findings|paragraph|summary)\s*:\s*")
_WORDS = re.compile(r"[a-z0-9.%/]+")


def build_facts(content: dict[str, Any], identity: list) -> str:
    """The facts the model may reword, with the patient's identifiers removed first."""
    return redact_identifiers(facts(content), identity)


def clean(text: str) -> str:
    """The paragraph without a leading label such as "Key findings:" and with whitespace tidied."""
    text = _LABEL.sub("", text or "", count=1).strip()
    return text


def copy_ratio(text: str, source_facts: str) -> float:
    """The share of the text's 4-word runs that also appear in the facts (1.0 means copied)."""
    words = _WORDS.findall(text.lower())
    source = _WORDS.findall(source_facts.lower())
    if len(words) < 4 or len(source) < 4:
        return 0.0
    runs = {tuple(source[i : i + 4]) for i in range(len(source) - 3)}
    hits = sum(1 for i in range(len(words) - 3) if tuple(words[i : i + 4]) in runs)
    return hits / (len(words) - 3)


def named_things(text: str) -> set[str]:
    """The tests, conditions and medicines named in a text, by their knowledge-base names."""
    found = {m.info.name.lower() for m in knowledge.find_lab_tests(text)}
    found |= {m.info.name.lower() for m in knowledge.find_conditions(text)}
    for mention in knowledge.find_medications(text):
        found |= {generic.lower() for generic in mention.info.generics}
    return found


def unlisted_names(text: str, source_facts: str) -> list[str]:
    """Tests, conditions and medicines the paragraph names that the facts do not."""
    return sorted(named_things(text) - named_things(source_facts))


def copied_sentences(text: str, source_facts: str) -> tuple[int, int]:
    """(sentences that are near copies of one fact line, sentences)."""
    lines = [
        _TAG.sub("", line).replace("For physician review.", "").strip().lower() for line in source_facts.splitlines()
    ]
    lines = [line for line in lines if line]
    sentences = [x.strip().lower() for x in re.split(r"(?<=[.!?])\s+", text) if len(x.split()) >= 4]
    copies = sum(1 for x in sentences if any(SequenceMatcher(None, x, line).ratio() >= SENTENCE_COPY for line in lines))
    return copies, len(sentences)


def check(text: str, source_facts: str, finish_reason: str = "stop") -> list[str]:
    """The codes of every check the paragraph fails (empty list: it may be used)."""
    reasons: list[str] = []
    words = text.split()
    if finish_reason == "length" or (text and text[-1] not in ".!?)\"'"):
        reasons.append("cut_off")
    if _NOTES.search(text):
        reasons.append("notes")
    if "\n" in text or _FORMAT.search(text):
        reasons.append("format")
    if len(words) > LONGEST:
        reasons.append("too_long")
    if len(words) < SHORTEST:
        reasons.append("too_short")
    if numbers_not_in_source(text, source_facts):
        reasons.append("invented_numbers")
    allowed = {m.lower() for m in _BANNED.findall(source_facts)}
    if any(m.lower() not in allowed for m in _BANNED.findall(text)):
        reasons.append("banned_words")
    if unlisted_names(text, source_facts):
        reasons.append("unlisted_names")
    seen = {m.lower() for m in _MORE_SEVERE.findall(source_facts)} | {
        m.lower() for m in _LESS_SEVERE.findall(source_facts)
    }
    escalated = [m for m in _MORE_SEVERE.findall(text) if m.lower() not in seen]
    softened = [m for m in _LESS_SEVERE.findall(text) if m.lower() not in seen]
    if (escalated and "[HIGH_RISK]" not in source_facts) or softened:
        reasons.append("severity_changed")  # "high-risk" only where the rules rated something high-risk; never "mild"
    copies, sentences = copied_sentences(text, source_facts)
    if len(words) >= 12 and (
        copy_ratio(text, source_facts) >= COPY_LIMIT or (sentences >= 3 and copies / sentences >= COPIED_SENTENCES)
    ):
        reasons.append("copies_facts")
    return reasons


def reason_text(codes: list[str]) -> str:
    """One sentence for the doctor: why the rule-built wording was kept."""
    sentence = (
        MESSAGES[codes[0]]
        + (f" (and {len(codes) - 1} more problem(s))" if len(codes) > 1 else "")
        + ", so it was not used"
    )
    return sentence[0].upper() + sentence[1:]  # not .capitalize(): that would turn "AI" into "ai"


@dataclass
class Written:
    """What came back for one summary: the paragraph if it passed, why not if it did not, and the raw answer for checks."""

    text: str | None
    reasons: list[str] = field(default_factory=list)
    raw: str = ""
    result: medgemma_client.ChatResult | None = None


async def write_paragraph(
    source_facts: str,
    *,
    prompt: Prompt = PROMPT_V2,
    base_url: str | None = None,
    transport: Any = None,
) -> Written:
    """Ask the model for the paragraph and check it. Raises MedGemmaUnavailable when the model cannot be used."""
    result = await medgemma_client.chat(
        prompt.instructions,
        f"Facts:\n{source_facts}",
        examples=prompt.examples,
        base_url=base_url,
        transport=transport,
    )
    text = clean(result.text)
    reasons = check(text, source_facts, result.finish_reason)
    return Written(text=None if reasons else text, reasons=reasons, raw=result.text, result=result)
