from services.ai_client import fallback_notice, generate_text
from services.ai_guard import numbers_not_in_source
from services.plain_language import rewrite_sections
from services.privacy import redact_identifiers
from services.report_text import detect_department, detect_keywords

DISCLAIMER = "This is not a medical diagnosis. Please consult a doctor."


def detect_report_type(text: str, file_name: str = "") -> str:
    department = detect_department(f"{file_name}\n{text}")
    return f"{department} report"


def build_rule_based_summary(text: str, category: str | None = None) -> str:
    cleaned = " ".join(text.split())
    keywords = detect_keywords(cleaned)
    report_type = detect_report_type(cleaned)
    category_name = category or "not selected"
    keyword_text = ", ".join(keywords[:8]) if keywords else "none"

    if not cleaned:
        return (
            f"Selected category: {category_name}. Detected medical keywords: {keyword_text}. "
            f"No readable text was available for summary. {DISCLAIMER}"
        )

    preview = cleaned[:220].strip()
    readable_hint = (
        "The document may contain medical values, prescriptions, or clinical notes that need a doctor's review."
        if keywords
        else f"The readable text begins with: {preview}. No strong medical keyword pattern was detected."
    )
    return (
        f"Selected category: {category_name}. Possible report type: {report_type}. "
        f"Detected medical keywords: {keyword_text}. {readable_hint} "
        f"{DISCLAIMER}"
    )


async def summarize_with_optional_llm(
    text: str, category: str | None = None, identity: list | None = None
) -> tuple[str, str, str | None]:
    """A plain-language summary of pasted or saved report text, for a reader with no medical training.

    The rules' alerts are shown next to it on the page, so the AI only explains the report.
    """
    result = await generate_text(
        instructions=(
            "Explain this medical report to a patient in simple, calm, everyday English. "
            "Use short sentences and no medical words. Keep it under 80 words.\n\n"
            "Use exactly these three parts, each heading on its own line:\n"
            "What this test is\n"
            "  One sentence.\n"
            "What to pay attention to\n"
            "  Look only at results the report itself marks as high, low or abnormal. "
            "Group them by what they relate to in the body (for example blood sugar, "
            "kidneys, liver, blood cells) and mention each group in one short, plain "
            "sentence, saying whether the report marks it high or low. Do not list "
            "values or test names. If nothing is marked, say so, and that this does "
            "not mean everything is normal.\n"
            "Ask your doctor\n"
            "  One short question.\n\n"
            "Rules: use only what the report says. Do not decide yourself whether "
            "anything is serious or dangerous, and do not use words like alarming or "
            "worrying. Do not diagnose or suggest treatment. Plain text only, no ** or #.\n"
            "End with: This is not a medical diagnosis. Please consult a doctor."
        ),
        prompt=f"Report category: {category or 'not selected'}\n\nReport text:\n"
        f"{redact_identifiers(text[:12000], identity)}",
    )

    if result.text:
        summary = result.text.strip()
        if numbers_not_in_source(summary, text):
            # A number that is not in the report must never reach the reader (AGENTS.md 6).
            fallback = rewrite_sections(build_rule_based_summary(text, category))
            return (
                fallback,
                "rule_based",
                "The AI summary used numbers that are not in the report, so it was not shown.",
            )
        if DISCLAIMER.lower() not in summary.lower():
            summary = f"{summary}\n\n{DISCLAIMER}"
        return rewrite_sections(summary), result.provider or "openai", None

    fallback = rewrite_sections(build_rule_based_summary(text, category))
    notice = fallback_notice(result.error)
    if notice:
        fallback = f"{fallback}\n\n{notice}"
    return fallback, "rule_based", result.error
