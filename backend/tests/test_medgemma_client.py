"""The MedGemma client (services/medgemma_client.py): only a local server is called, every failure is a clean error.

No model and no network: a mock transport stands in for the llama.cpp server.
"""

import json

import httpx
import pytest

from config import Settings, settings
from services import medgemma_client as client
from services.medgemma_client import MedGemmaUnavailable, address_is_local

LOCAL = "http://llm:8080"


def answer(text="A paragraph.", finish="stop", **usage):
    return {
        "choices": [{"message": {"content": text}, "finish_reason": finish}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 30, **usage},
    }


def transport(handler):
    return httpx.MockTransport(handler)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:8080",
        "http://localhost:8080",
        "http://llm:8080",
        "http://10.0.0.5:8080",
        "http://192.168.1.4",
        "http://[::1]:8080",
    ],
)
def test_local_and_private_addresses_are_accepted(url):
    assert address_is_local(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://api.openai.com",
        "http://example.com:8080",
        "http://8.8.8.8",
        "ftp://127.0.0.1",
        "",
        "127.0.0.1:8080",
        "http://generativelanguage.googleapis.com",
    ],
)
def test_outside_addresses_are_refused(url):
    assert not address_is_local(url)


def test_the_model_is_off_and_local_by_default():
    assert Settings().medgemma_enabled is False
    assert address_is_local(Settings().medgemma_url)
    assert settings.medgemma_enabled is False  # the test run itself never starts the model


@pytest.mark.anyio
async def test_the_request_is_deterministic_and_stops_at_the_end_of_the_paragraph():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["body"] = json.loads(request.content)
        return httpx.Response(
            200, json=answer("Creatinine is high at 1.51 mg/dL.", prompt_tokens=300, completion_tokens=12)
        )

    result = await client.chat("INSTRUCTIONS", "Facts:\n- a", base_url=LOCAL, transport=transport(handler))
    assert seen["url"] == "http://llm:8080/v1/chat/completions"
    body = seen["body"]
    assert body["temperature"] == 0 and body["seed"] == client.SEED and body["max_tokens"] == client.MAX_TOKENS
    assert body["stop"] == ["\n\n"]
    assert [m["role"] for m in body["messages"]] == ["system", "user"]
    assert (result.text, result.finish_reason, result.prompt_tokens, result.completion_tokens) == (
        "Creatinine is high at 1.51 mg/dL.",
        "stop",
        300,
        12,
    )


@pytest.mark.anyio
async def test_an_outside_address_is_refused_before_any_request_is_made():
    def handler(request: httpx.Request) -> httpx.Response:  # pragma: no cover - must not be reached
        raise AssertionError("a patient's facts must never be sent to an outside address")

    with pytest.raises(MedGemmaUnavailable, match="own network"):
        await client.chat("i", "p", base_url="https://api.example.com", transport=transport(handler))


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("handler", "words"),
    [
        (lambda request: (_ for _ in ()).throw(httpx.ReadTimeout("slow")), "too long"),
        (lambda request: (_ for _ in ()).throw(httpx.ConnectError("down")), "did not answer"),
        (lambda request: httpx.Response(503, json={"error": "loading"}), "did not answer"),
        (lambda request: httpx.Response(200, json={"unexpected": True}), "could not be read"),
        (lambda request: httpx.Response(200, content=b"not json"), "could not be read"),
    ],
)
async def test_every_failure_becomes_one_clean_error(handler, words):
    with pytest.raises(MedGemmaUnavailable, match=words):
        await client.chat("i", "p", base_url=LOCAL, transport=transport(handler))


@pytest.mark.anyio
async def test_a_cut_off_answer_is_reported_as_cut_off():
    result = await client.chat(
        "i",
        "p",
        base_url=LOCAL,
        transport=transport(lambda r: httpx.Response(200, json=answer("Half a sen", finish="length"))),
    )
    assert result.finish_reason == "length"


@pytest.mark.anyio
async def test_the_servers_own_timing_is_kept_apart_from_the_wall_clock():
    reply = {**answer("A paragraph that is long enough."), "timings": {"prompt_ms": 20000.0, "predicted_ms": 15500.0}}
    result = await client.chat("i", "p", base_url=LOCAL, transport=transport(lambda r: httpx.Response(200, json=reply)))
    assert (
        result.server_seconds == 35.5 and result.seconds < 5
    )  # a machine that sleeps mid-call stretches only `seconds`
    plain = await client.chat(
        "i", "p", base_url=LOCAL, transport=transport(lambda r: httpx.Response(200, json=answer()))
    )
    assert plain.server_seconds == 0.0
