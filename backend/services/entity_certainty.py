"""Which entities are model suggestions. One place, so a new model cannot slip into a finding by being forgotten.

A model suggestion (BioBERT today, MedGemma later) is shown as "model suggestion" with low confidence, and is never
presented as a finding: it must not raise a flag, appear in the summary's facts, reach the medication check or the
patient's summary. Every such filter calls `is_model_suggestion`; nothing compares `method` with a model's name
directly (tests/test_model_suggestions.py fails if it finds one).
"""

from __future__ import annotations

from typing import Any

MODEL_METHODS = frozenset({"biobert", "medgemma"})
SUGGESTION_CERTAINTY = "model suggestion"


def is_model_suggestion(entity: dict[str, Any]) -> bool:
    """True for an entity a language model suggested, by its method or by its certainty label."""
    return entity.get("method") in MODEL_METHODS or entity.get("certainty") == SUGGESTION_CERTAINTY
