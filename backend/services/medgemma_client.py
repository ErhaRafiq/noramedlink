"""Client for the local llama.cpp server that runs MedGemma (see docs/medgemma.md).

The model runs on this server, in its own process, and this module only makes an HTTP call to it. Three rules:
- the address must be this machine or its private network (a single-word container name, localhost or a private IP), so a
  patient's facts can never be sent to an outside service by a wrong setting;
- the call has a time limit and every failure becomes `MedGemmaUnavailable`, so a stopped or slow model never breaks a
  request: the caller keeps the rule-based wording;
- nothing is logged but counts and seconds (never the prompt, the facts or the answer).
"""

from __future__ import annotations

import base64
import ipaddress
import logging
import time
from collections.abc import Sequence
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

from config import settings

logger = logging.getLogger("nora.medgemma")

MAX_TOKENS = 170  # the paragraph is at most 70 words, about 100 tokens: a longer answer is cut off and rejected
STOP = ["\n\n"]  # the paragraph ends at the first blank line, so no notes after it are ever written
SEED = 7  # with temperature 0, the same facts give the same paragraph


class MedGemmaUnavailable(Exception):
    """The model could not be used: refused address, not running, too slow or an unreadable answer. The message is safe to store."""


@dataclass(frozen=True)
class ChatResult:
    text: str
    finish_reason: str  # "stop" when the model ended by itself, "length" when it was cut off at MAX_TOKENS
    prompt_tokens: int
    completion_tokens: int
    seconds: float  # wall-clock time of the call
    server_seconds: float = 0.0  # the server's own time (prompt plus writing); unaffected by the machine sleeping


def address_is_local(url: str) -> bool:
    """True for localhost, a private or loopback IP, or a single-word host name (a container on the private network)."""
    host = (urlparse(url).hostname or "").lower()
    if not host or urlparse(url).scheme not in ("http", "https"):
        return False
    if host == "localhost":
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return "." not in host  # "llm" is a name on the private network; "example.com" is not
    return address.is_loopback or address.is_private or address.is_link_local


def build_messages(instructions: str, prompt: str, examples: tuple[tuple[str, str], ...] = ()) -> list[dict[str, str]]:
    """System instructions, then each earlier (question, answer) example, then the real question."""
    messages = [{"role": "system", "content": instructions}]
    for question, answer in examples:
        messages += [{"role": "user", "content": question}, {"role": "assistant", "content": answer}]
    return [*messages, {"role": "user", "content": prompt}]


def attach_images(messages: list[dict], images: Sequence[bytes]) -> list[dict]:
    """The same messages with the pictures in the last user message, in the OpenAI form llama.cpp's server reads:
    content = [image_url (a data URI), ..., text]. The pictures go first so the question comes after them."""
    if not images:
        return messages
    parts: list[dict] = [
        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(data).decode("ascii")}}
        for data in images
    ]
    last = messages[-1]
    return [*messages[:-1], {**last, "content": [*parts, {"type": "text", "text": last["content"]}]}]


async def chat(
    instructions: str,
    prompt: str,
    *,
    examples: tuple[tuple[str, str], ...] = (),
    max_tokens: int = MAX_TOKENS,
    base_url: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
    timeout: float | None = None,
    images: Sequence[bytes] = (),
    stop: list[str] | None = STOP,
) -> ChatResult:
    """One answer from the model, written deterministically (temperature 0). With `images` (JPEG bytes) the model looks
    at them too; that needs the vision projector file next to the model (docs/medgemma.md) and a longer time limit."""
    url = (base_url or settings.medgemma_url).rstrip("/")
    if not address_is_local(url):
        raise MedGemmaUnavailable("The model address is not on this server's own network, so it was not called.")
    body = {
        "messages": attach_images(build_messages(instructions, prompt, examples), images),
        "temperature": 0,
        "seed": SEED,
        "max_tokens": max_tokens,
    }
    if stop:
        body["stop"] = stop
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(
            transport=transport,
            timeout=timeout
            or (settings.medgemma_image_timeout_seconds if images else settings.medgemma_timeout_seconds),
        ) as client:
            response = await client.post(f"{url}/v1/chat/completions", json=body)
        response.raise_for_status()
        data = response.json()
        choice = data["choices"][0]
        result = ChatResult(
            text=str(choice["message"]["content"] or ""),
            finish_reason=str(choice.get("finish_reason") or ""),
            prompt_tokens=int(data.get("usage", {}).get("prompt_tokens", 0)),
            completion_tokens=int(data.get("usage", {}).get("completion_tokens", 0)),
            seconds=time.perf_counter() - started,
            server_seconds=(
                float(data.get("timings", {}).get("prompt_ms", 0))
                + float(data.get("timings", {}).get("predicted_ms", 0))
            )
            / 1000,
        )
    except httpx.TimeoutException as exc:
        raise MedGemmaUnavailable("The AI summary service took too long to answer.") from exc
    except httpx.HTTPError as exc:
        raise MedGemmaUnavailable(f"The AI summary service did not answer ({type(exc).__name__}).") from exc
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise MedGemmaUnavailable("The AI summary service sent an answer that could not be read.") from exc
    logger.info(
        "MedGemma wrote %d tokens in %.0f s (finish: %s, %d picture(s) sent).",
        result.completion_tokens,
        result.seconds,
        result.finish_reason,
        len(images),
    )
    return result
