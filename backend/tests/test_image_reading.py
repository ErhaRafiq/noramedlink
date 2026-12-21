"""Picture routing, preparation and the background reading job (no database, no network, no model)."""

import asyncio
import base64
import dataclasses
import io
import json

import httpx
import pytest
from PIL import Image

from config import settings
from models import PatientReport
from services import image_prep, image_reading, medgemma_client
from services.image_reading import choose_route

WORDS = "Haemoglobin 13.2 g/dL Platelets 250 Creatinine 0.9 mg/dL Glucose fasting 92 mg/dL " * 3


# ---------------------------------------------------------------------------------------------------- routing
@pytest.mark.parametrize(
    ("file_type", "kind", "text", "score", "route"),
    [
        ("pdf", "auto", "", None, "text"),  # a PDF never goes to the image model
        ("jpg", "auto", WORDS, 0.95, "text"),  # a clean photo of a report: OCR is enough
        ("jpg", "auto", WORDS, 0.50, "transcribe"),  # OCR unsure: the model reads it too
        ("jpg", "auto", "Haemoglobin 13.2 Platelets 250 Glucose 92", 0.95, "transcribe"),  # very little text
        ("jpg", "auto", "", None, "xray"),  # no text at all: an X-ray or scan
        ("png", "xray", WORDS, 0.95, "xray"),  # the patient said X-ray
        ("jpg", "document", "", None, "transcribe"),  # said document, nothing read: still try the model
        ("heic", "auto", "", None, "xray"),
    ],
)
def test_route_by_type_and_ocr_result(file_type, kind, text, score, route):
    assert choose_route(file_type=file_type, kind=kind, ocr_text=text, ocr_score=score).name == route


# ---------------------------------------------------------------------------------------------------- the answer
def test_a_normal_observation_passes_and_gets_the_doctor_note():
    text = "The lungs look clear. A small shadow on the right side could be a minor issue (low confidence)."
    assert image_reading.check_answer("xray", text, "stop") == []
    out = image_reading.final_text("xray", text)
    assert out.endswith("not a diagnosis.") and "doctor should review" in out


@pytest.mark.parametrize(
    "text",
    [
        "You have pneumonia and the scan confirms it, which is a definite finding on the right lung side.",
        "The diagnosis is pneumonia of the right lower lobe, take 500 mg amoxicillin three times a day.",
        "It is certainly a fracture of the left forearm bone in two places, seen very clearly here.",
    ],
)
def test_definite_wording_is_withheld(text):
    assert "definite_wording" in image_reading.check_answer("xray", text, "stop")


def test_a_disclaimer_is_not_mistaken_for_a_diagnosis():
    text = "I cannot confirm any condition from this picture alone, and nothing here is definite. Please see a doctor today."
    assert image_reading.check_answer("xray", text, "stop") == []


def test_empty_and_cut_off_answers_are_withheld():
    assert "empty" in image_reading.check_answer("xray", "ok", "stop")
    long_text = "The picture shows a chest with two lungs and a heart in the middle of it " * 3
    assert image_reading.check_answer("xray", long_text, "length") == ["cut_off"]


# ---------------------------------------------------------------------------------------------------- preparation
def test_a_large_sideways_photo_is_turned_upright_and_cut_to_2000_px():
    image = Image.new("RGB", (4000, 3000), (240, 240, 240))
    exif = Image.Exif()
    exif[274] = 6  # rotated 90 degrees
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", exif=exif)
    with Image.open(io.BytesIO(buffer.getvalue())) as opened:
        out = image_prep.prepare_for_ocr(opened)
    assert max(out.size) == 2000 and out.height > out.width  # upright: now taller than wide


def test_a_flat_photo_gets_more_contrast_and_a_sharp_one_is_left_alone():
    flat = Image.new("RGB", (200, 200), (120, 120, 120))
    for x in range(100):
        for y in range(200):
            flat.putpixel((x, y), (135, 135, 135))
    assert image_prep.is_flat(flat)
    assert image_prep.prepare_for_model(flat, document=True).contrast_raised
    assert not image_prep.prepare_for_model(flat, document=False).contrast_raised  # a radiograph is never adjusted
    sharp = Image.new("RGB", (100, 100), (0, 0, 0))
    sharp.paste((255, 255, 255), (0, 0, 50, 100))
    assert not image_prep.is_flat(sharp)


def test_heic_and_transparent_pngs_become_rgb_jpeg_for_the_model():
    heic = io.BytesIO()
    Image.new("RGB", (64, 64), (10, 80, 160)).save(heic, format="HEIF")
    with Image.open(io.BytesIO(heic.getvalue())) as opened:
        prepared = image_prep.prepare_for_model(opened, document=False)
    assert prepared.jpeg[:2] == b"\xff\xd8" and (prepared.width, prepared.height) == (64, 64)
    assert image_prep.upright_rgb(Image.new("RGBA", (4, 4), (0, 0, 0, 0))).getpixel((0, 0)) == (255, 255, 255)


# ---------------------------------------------------------------------------------------------------- the request
def test_the_picture_goes_in_the_last_user_message_as_a_data_uri():
    messages = medgemma_client.build_messages("You are an expert radiologist.", "Describe it.")
    out = medgemma_client.attach_images(messages, [b"\xff\xd8jpegbytes"])
    assert out[0] == {"role": "system", "content": "You are an expert radiologist."}
    parts = out[-1]["content"]
    assert parts[0]["type"] == "image_url" and parts[1] == {"type": "text", "text": "Describe it."}
    url = parts[0]["image_url"]["url"]
    assert url.startswith("data:image/jpeg;base64,") and base64.b64decode(url.split(",")[1]) == b"\xff\xd8jpegbytes"
    assert medgemma_client.attach_images(messages, []) == messages  # no picture: a plain text message as before


def _server(answer: str, finish: str = "stop"):
    seen: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": answer}, "finish_reason": finish}],
                "usage": {"prompt_tokens": 300},
            },
        )

    return httpx.MockTransport(handler), seen


# ---------------------------------------------------------------------------------------------------- the job
class FakeDb:
    def __init__(self, report):
        self.report = report

    def get(self, _model, _id):
        return self.report

    def commit(self):
        pass

    def rollback(self):
        pass


def _report(tmp_path, kind="xray", status="queued"):
    path = tmp_path / "xray.jpg"
    Image.new("L", (300, 300), 90).save(path, "JPEG")
    return PatientReport(
        id=7, file_url=str(path), structured_data_json={"image_reading": image_reading.reading_state(kind, status)}
    )


def _run(report, transport):
    return asyncio.run(image_reading.process(FakeDb(report), 7, transport=transport))


def test_an_xray_is_read_and_stored_with_its_label(tmp_path, monkeypatch):
    monkeypatch.setattr(medgemma_client, "settings", dataclasses.replace(settings, medgemma_enabled=True))
    report = _report(tmp_path)
    transport, seen = _server(
        "The chest looks clear. A small shadow at the base could be a minor issue (low confidence)."
    )
    assert _run(report, transport) == "ready"
    state = image_reading.state_of(report)
    assert state["label"] == "AI observation – not a diagnosis" and "doctor should review" in state["text"]
    body = seen[0]
    assert body["messages"][0]["content"] == image_reading.XRAY_SYSTEM
    # the worked example comes before the picture; the picture is in the last message
    assert body["messages"][-1]["content"][0]["type"] == "image_url"
    assert "stop" not in body  # a multi-paragraph answer is allowed for pictures


def test_a_diagnosis_sounding_answer_is_withheld(tmp_path):
    report = _report(tmp_path)
    transport, _ = _server("You have pneumonia. The scan confirms it, this is definitely what is going on here.")
    assert _run(report, transport) == "rejected"
    state = image_reading.state_of(report)
    assert "text" not in state and "diagnosis" in state["reason"]


def test_a_model_that_is_down_leaves_the_report_with_a_reason(tmp_path):
    def down(_request):
        raise httpx.ConnectError("refused")

    report = _report(tmp_path)
    assert _run(report, httpx.MockTransport(down)) == "failed"
    assert "did not answer" in image_reading.state_of(report)["reason"]


def test_a_finished_reading_is_not_done_twice(tmp_path):
    report = _report(tmp_path, status="ready")
    transport, seen = _server("x")
    assert _run(report, transport) is None and seen == []


def test_the_state_without_the_model_says_so(monkeypatch):
    monkeypatch.setattr(image_reading, "settings", dataclasses.replace(settings, medgemma_enabled=False))
    state = image_reading.initial_state("xray")
    assert state["status"] == "unavailable" and "not switched on" in state["reason"]
