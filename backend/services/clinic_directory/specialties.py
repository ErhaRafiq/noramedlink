"""The filter groups of the clinic list. Google's own category word (64 different ones in the Islamabad data) is
mapped to one of a dozen groups a patient understands. The first rule that matches wins, so the order matters."""

from __future__ import annotations

GROUPS: dict[str, str] = {
    "general": "General doctors",
    "hospital": "Hospitals",
    "clinic": "Clinics and medical centres",
    "diagnostics": "Labs and scans",
    "children": "Children's doctors",
    "women": "Women's health",
    "skin": "Skin and hair",
    "mental": "Mental health",
    "digestive": "Stomach and liver",
    "hormones": "Diabetes and hormones",
    "heart_lungs": "Heart and lungs",
    "neuro": "Brain and nerves",
    "surgery": "Surgeons",
    "dental": "Dental",
    "physio": "Physiotherapy and pain",
    "homecare": "Home care and nursing",
    "other": "Other",
}

# (word found in the category, group). Specific words come before general ones ("psychiatric hospital" is mental
# health, not a hospital; "pediatric surgeon" is a children's doctor, not a surgeon).
RULES: list[tuple[str, str]] = [
    ("psychiatr", "mental"),
    ("psycholog", "mental"),
    ("mental", "mental"),
    ("addiction", "mental"),
    ("sexolog", "mental"),
    ("pediatric", "children"),
    ("paediatric", "children"),
    ("children", "children"),
    ("gynecolog", "women"),
    ("gynaecolog", "women"),
    ("obstetric", "women"),
    ("fertility", "women"),
    ("dermatolog", "skin"),
    ("skin", "skin"),
    ("gastroenterolog", "digestive"),
    ("hepatolog", "digestive"),
    ("diabetolog", "hormones"),
    ("endocrinolog", "hormones"),
    ("cardiolog", "heart_lungs"),
    ("heart", "heart_lungs"),
    ("pulmonolog", "heart_lungs"),
    ("neurosurgeon", "neuro"),
    ("neurolog", "neuro"),
    ("surgeon", "surgery"),
    ("dental", "dental"),
    ("dentist", "dental"),
    ("physical therap", "physio"),
    ("physiotherap", "physio"),
    ("pain management", "physio"),
    ("home health", "homecare"),
    ("home care", "homecare"),
    ("nursing", "homecare"),
    ("diagnostic", "diagnostics"),
    ("imaging", "diagnostics"),
    ("laborator", "diagnostics"),
    ("hospital", "hospital"),
    ("clinic", "clinic"),
    ("medical center", "clinic"),
    ("medical centre", "clinic"),
    ("medical group", "clinic"),
    ("medical office", "clinic"),
    ("health center", "clinic"),
    ("doctor", "general"),
    ("general practitioner", "general"),
    ("family practice", "general"),
    ("internist", "general"),
    ("physician", "general"),
    ("consultant", "general"),
]


def group_for(category: str | None, title: str = "") -> str:
    """The filter group of a listing: from Google's category word, or from the name when the category is blank."""
    for text in ((category or "").lower(), (title or "").lower() if not (category or "").strip() else ""):
        if not text:
            continue
        for word, group in RULES:
            if word in text:
                return group
    return "other"


def label(key: str) -> str:
    return GROUPS.get(key, GROUPS["other"])
