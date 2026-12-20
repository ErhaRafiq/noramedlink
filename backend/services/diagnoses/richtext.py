"""Rich-text notes. The editor in the browser (TipTap) sends a JSON document, never HTML. This module checks it against a
small allow-list and returns a cleaned copy, so what is stored can only be headings, paragraphs, lists and bold text."""

from typing import Any

MAX_CHARS = 20_000
MAX_NODES = 2_000
_BLOCKS = {"paragraph", "heading", "bulletList", "orderedList", "listItem"}
_INLINE = {"text", "hardBreak"}


class RichTextError(ValueError):
    pass


def empty() -> dict[str, Any]:
    return {"type": "doc", "content": []}


def _clean(node: Any, counter: list[int], depth: int) -> dict[str, Any]:
    if not isinstance(node, dict) or depth > 8:
        raise RichTextError("The notes are not in a form we can store.")
    counter[0] += 1
    if counter[0] > MAX_NODES:
        raise RichTextError("The notes are too long.")
    kind = node.get("type")
    if kind == "text":
        text = node.get("text")
        if not isinstance(text, str):
            raise RichTextError("The notes are not in a form we can store.")
        marks = []
        for mark in node.get("marks") or []:
            if not isinstance(mark, dict) or mark.get("type") not in ("bold", "italic"):
                raise RichTextError("Only bold and italic text are allowed in notes.")
            marks.append({"type": mark["type"]})
        out: dict[str, Any] = {"type": "text", "text": text}
        if marks:
            out["marks"] = marks
        return out
    if kind == "hardBreak":
        return {"type": "hardBreak"}
    if kind not in _BLOCKS:
        raise RichTextError("Only headings, paragraphs, bullet and numbered lists are allowed in notes.")
    out = {"type": kind}
    if kind == "heading":
        level = (node.get("attrs") or {}).get("level")
        out["attrs"] = {"level": level if level in (2, 3) else 2}
    content = node.get("content") or []
    if not isinstance(content, list):
        raise RichTextError("The notes are not in a form we can store.")
    out["content"] = [_clean(child, counter, depth + 1) for child in content]
    return out


def plain_text(doc: dict[str, Any]) -> str:
    parts: list[str] = []

    def walk(node: dict[str, Any]) -> None:
        if node.get("type") == "text":
            parts.append(node.get("text", ""))
        for child in node.get("content") or []:
            walk(child)
        if node.get("type") in _BLOCKS:
            parts.append("\n")

    walk(doc)
    return "".join(parts).strip()


def validate(doc: Any) -> dict[str, Any]:
    """The cleaned document; RichTextError when it holds anything outside the allow-list."""
    if doc in (None, {}):
        return empty()
    if not isinstance(doc, dict) or doc.get("type") != "doc":
        raise RichTextError("The notes are not in a form we can store.")
    counter = [0]
    content = doc.get("content") or []
    if not isinstance(content, list):
        raise RichTextError("The notes are not in a form we can store.")
    cleaned = {"type": "doc", "content": [_clean(child, counter, 1) for child in content]}
    if len(plain_text(cleaned)) > MAX_CHARS:
        raise RichTextError("The notes are too long.")
    return cleaned
