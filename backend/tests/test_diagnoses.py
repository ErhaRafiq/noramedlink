"""Part C rules that need no database: the rich-text allow-list, the test list, the audit and closure lists."""

import pytest

from services import audit
from services.diagnoses import catalogue, richtext


def doc(*blocks):
    return {"type": "doc", "content": list(blocks)}


def para(text, marks=None):
    node = {"type": "text", "text": text}
    if marks:
        node["marks"] = [{"type": m} for m in marks]
    return {"type": "paragraph", "content": [node]}


def test_plain_notes_pass_and_are_copied():
    original = doc(
        {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Plan"}]},
        para("Drink water", ["bold"]),
        {"type": "bulletList", "content": [{"type": "listItem", "content": [para("Rest")]}]},
    )
    cleaned = richtext.validate(original)
    assert cleaned == original
    assert cleaned is not original


def test_empty_notes_are_allowed():
    assert richtext.validate(None) == richtext.empty()
    assert richtext.validate({}) == richtext.empty()


@pytest.mark.parametrize(
    "bad",
    [
        doc({"type": "script", "content": []}),
        doc({"type": "paragraph", "content": [{"type": "image", "attrs": {"src": "x"}}]}),
        doc(para("x", ["link"])),
        {"type": "paragraph"},
        "<b>hello</b>",
        doc({"type": "paragraph", "content": "text"}),
    ],
)
def test_anything_outside_the_allow_list_is_refused(bad):
    with pytest.raises(richtext.RichTextError):
        richtext.validate(bad)


def test_unknown_attributes_are_dropped():
    cleaned = richtext.validate(doc({"type": "heading", "attrs": {"level": 1, "onclick": "x"}, "content": []}))
    assert cleaned["content"][0]["attrs"] == {"level": 2}


def test_notes_that_are_too_long_are_refused():
    with pytest.raises(richtext.RichTextError):
        richtext.validate(doc(para("a" * (richtext.MAX_CHARS + 1))))


def test_deep_nesting_is_refused():
    node = {"type": "paragraph", "content": []}
    for _ in range(12):
        node = {"type": "listItem", "content": [node]}
    with pytest.raises(richtext.RichTextError):
        richtext.validate(doc(node))


def test_the_test_list_has_a_name_and_prep_for_each():
    items = catalogue.tests()
    assert {"Complete blood count (CBC)", "HbA1c", "Lipid profile"} <= {i["name"] for i in items}
    assert all(i["name"] and i["prep"] for i in items)


def test_every_new_audit_action_reads_as_a_sentence():
    for action in ("diagnosis.create", "diagnosis.publish", "diagnosis.edit", "diagnosis.view", "test.suggest"):
        assert audit.ACTIONS[action]
