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
            "You explain a medical report to a patient with no medical background. "
            "Write 2 to 3 short sentences in total, in plain everyday English, "
            "like a kind friend would say it. No headings, no lists, no bullet points.\n\n"
            "How to find results that are out of range:\n"
            "- If the report marks a result as high, low, abnormal, H, L or with "
            "a star or arrow, use that.\n"
            "- If it has no such mark, compare the value with the reference range "
            "printed next to it in the report. Below the range means low, above "
            "it means high.\n"
            "- If a result has no mark and no reference range, leave it out. "
            "Do not guess ranges from your own knowledge.\n\n"
            "Sentence 1: say in simple words what kind of test this is.\n"
            "Sentence 2: say which areas of health are high or low, grouped "
            "together in everyday words (for example: 'Your blood sugar is a bit "
            "above the normal range and your blood count is below it.'). If "
            "everything is within range, say so. If the report gives no ranges to "
            "compare with, say the report does not show normal ranges, so a "
            "doctor should go over it.\n"
            "Sentence 3 (optional): one short question they could ask their doctor.\n\n"
            "Rules: use only what the report says. No medical terms, test names or "
            "numbers. Do not say whether anything is serious, do not diagnose, do not "
            "suggest treatment, and do not use words like alarming or worrying. "
            "Plain text only. Do not add a disclaimer."
        ),
        prompt=f"Report category: {category or 'not selected'}\n\nReport text:\n"
        f"{redact_identifiers(text[:12000], identity)}",
        # max_tokens=120,
    )

    if result.text:
        summary = result.text.strip().replace("**", "").replace("#", "")
        if numbers_not_in_source(summary, text):
            # A number that is not in the report must never reach the reader (AGENTS.md 6).
            fallback = rewrite_sections(build_rule_based_summary(text, category))
            return (
                fallback,
                "rule_based",
                "The AI summary used numbers that are not in the report, so it was not shown.",
            )
        final_text = f"{summary}\n\n{DISCLAIMER}"
        return rewrite_sections(final_text), result.provider or "openai", None

    fallback = rewrite_sections(build_rule_based_summary(text, category))
    notice = fallback_notice(result.error)
    if notice:
        fallback = f"{fallback}\n\n{notice}"
    return fallback, "rule_based", result.error
