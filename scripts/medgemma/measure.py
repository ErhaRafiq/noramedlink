"""Measures MedGemma speed and memory on this machine, with the real summary prompts (synthetic patients only).

Starts the llama.cpp server on localhost with the Q4_K_M model, waits until it is ready, then writes the physician summary
for some of the 12 synthetic patients, one at a time (the way the app will run it), and records:
  - model load time and memory after loading,
  - for each summary: prompt tokens, prompt speed, tokens written, writing speed, total seconds,
  - peak memory (peak working set of the server process).
Nothing leaves the machine; no token or key is involved.

    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\measure.py                  3 cases (shortest, middle, longest prompt)
    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\measure.py --cases all       all 12
    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\measure.py --threads 8       another thread count
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

import httpx
import psutil

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "medgemma"))

from summary_cases import load_cases  # noqa: E402

from services.icse import medgemma_wording as wording  # noqa: E402
from services.medgemma_client import build_messages  # noqa: E402

SERVER = ROOT / "backend" / "models" / "llama.cpp" / "bin" / "llama-server.exe"
MODEL = ROOT / "backend" / "models" / "medgemma" / "medgemma-1.5-4b-it-Q4_K_M.gguf"
RESULTS = ROOT / "scripts" / "medgemma" / "results"
PORT = 8089
MAX_TOKENS = 170  # the same limit and stop as the app (services/medgemma_client.py)


def start(threads: int, context: int) -> tuple[subprocess.Popen, float]:
    command = [
        str(SERVER), "-m", str(MODEL), "--host", "127.0.0.1", "--port", str(PORT),
        "-c", str(context), "-t", str(threads), "--parallel", "1", "--cache-ram", "0",
    ]  # fmt: skip
    started = time.perf_counter()
    process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(300):
        try:
            if httpx.get(f"http://127.0.0.1:{PORT}/health", timeout=2).status_code == 200:
                return process, time.perf_counter() - started
        except httpx.HTTPError:
            pass
        if process.poll() is not None:
            sys.exit("ABORT: the llama.cpp server stopped while loading the model.")
        time.sleep(1)
    process.kill()
    sys.exit("ABORT: the model did not load within 5 minutes.")


def write_summary(case: dict) -> dict:
    body = {
        "messages": build_messages(wording.PROMPT_V2.instructions, case["prompt"], wording.PROMPT_V2.examples),
        "temperature": 0,
        "seed": 7,
        "max_tokens": MAX_TOKENS,
        "stop": ["\n\n"],
    }
    started = time.perf_counter()
    reply = httpx.post(f"http://127.0.0.1:{PORT}/v1/chat/completions", json=body, timeout=900).json()
    seconds = time.perf_counter() - started
    timings = reply.get("timings", {})
    return {
        "patient": case["patient"],
        "prompt_tokens": reply["usage"]["prompt_tokens"],
        "written_tokens": reply["usage"]["completion_tokens"],
        "prompt_tokens_per_s": round(timings.get("prompt_per_second", 0), 1),
        "written_tokens_per_s": round(timings.get("predicted_per_second", 0), 1),
        "prompt_s": round(timings.get("prompt_ms", 0) / 1000, 1),
        "writing_s": round(timings.get("predicted_ms", 0) / 1000, 1),
        "total_s": round(seconds, 1),
        "text": " ".join(reply["choices"][0]["message"]["content"].split()),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--context", type=int, default=2048)
    parser.add_argument("--cases", default="3", help='"3" (shortest, middle, longest prompt) or "all"')
    args = parser.parse_args()
    if not MODEL.exists():
        sys.exit(f"ABORT: {MODEL} not found. Run download_model.py, convert and quantize first.")

    cases = sorted(load_cases(), key=lambda c: len(c["prompt"]))
    if args.cases != "all":
        cases = [cases[0], cases[len(cases) // 2], cases[-1]]
    free_before = psutil.virtual_memory().available / 1e9

    process, load_seconds = start(args.threads, args.context)
    server = psutil.Process(process.pid)
    after_load = server.memory_info().rss / 1e9
    runs = []
    try:
        for case in cases:
            run = write_summary(case)
            run["rss_gb"] = round(server.memory_info().rss / 1e9, 2)
            runs.append(run)
            print(
                f"{run['patient']}: {run['prompt_tokens']} in ({run['prompt_tokens_per_s']} tok/s, {run['prompt_s']} s), "
                f"{run['written_tokens']} out ({run['written_tokens_per_s']} tok/s, {run['writing_s']} s), "
                f"total {run['total_s']} s, memory {run['rss_gb']} GB",
                flush=True,
            )
        info = server.memory_info()
        peak = getattr(info, "peak_wset", info.rss) / 1e9
    finally:
        process.terminate()
        process.wait(timeout=30)

    result = {
        "when": datetime.now().isoformat(timespec="seconds"),
        "model": MODEL.name,
        "machine": "laptop: Intel Core i5-8350U, 4 cores / 8 threads, 15.8 GB RAM, no GPU",
        "threads": args.threads,
        "context": args.context,
        "free_ram_before_gb": round(free_before, 1),
        "load_seconds": round(load_seconds, 1),
        "memory_after_load_gb": round(after_load, 2),
        "peak_memory_gb": round(peak, 2),
        "runs": runs,
    }
    totals = [r["total_s"] for r in runs]
    result["total_s_min_mean_max"] = [round(min(totals), 1), round(sum(totals) / len(totals), 1), round(max(totals), 1)]
    RESULTS.mkdir(exist_ok=True)
    path = RESULTS / f"measure_laptop_t{args.threads}_c{args.context}.json"
    path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(
        f"\nLoad {result['load_seconds']} s | memory after load {result['memory_after_load_gb']} GB | "
        f"peak {result['peak_memory_gb']} GB | seconds per summary min/mean/max {result['total_s_min_mean_max']}"
    )
    print(f"Saved {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
