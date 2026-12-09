"""Benchmark of MedGemma's wording of the physician summary's key findings (ICSE FE-2). Synthetic data only.

For each of the 12 synthetic patients (icse_samples/, the real rule-built facts) it asks the model for the paragraph, with
the old instructions (v1) and the new ones (v2), and applies the same checks the app applies (services/icse/medgemma_wording).
A paragraph that fails a check is replaced by the rule-built sentence, exactly as in the app. It reports, per instruction set:

  - pass rate and fallback rate, and why each fallback happened (every failed check counted, plus the first one),
  - invented numbers (in the raw paragraph; none can reach the doctor, the check keeps the rule sentence),
  - banned words (normal, safe, a diagnosis, advice) and changed severities in the raw paragraph,
  - coverage of serious findings (HIGH_RISK and CAUTION facts): how many have their value in the delivered key findings,
  - seconds per summary and the server's peak memory.

The "rules only" row is the rule-built sentence alone (no model): it is what a doctor sees when the model is off or a check fails.

    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\benchmark_summary.py run --version v1      (about 15 minutes of CPU)
    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\benchmark_summary.py run --version v2
    backend\\venv\\Scripts\\python.exe scripts\\medgemma\\benchmark_summary.py report                  table, CSV and chart
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import re
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path

import psutil

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "medgemma"))

from measure import PORT, start  # noqa: E402
from summary_cases import load_cases  # noqa: E402

from services.ai_guard import numbers_not_in_source  # noqa: E402
from services.icse import medgemma_wording as wording  # noqa: E402

RESULTS = ROOT / "scripts" / "medgemma" / "results"
TABLE = ROOT / "scripts" / "icse_bench" / "MEDGEMMA_SUMMARY_RESULTS.md"
CHART = ROOT / "docs" / "figures" / "medgemma_summary_benchmark.png"
LABELS = {
    "rules": "Rules only (no model)",
    "v1": "MedGemma, old instructions (v1)",
    "v2": "MedGemma, new instructions (v2)",
}
NUMBER = re.compile(r"(?<![A-Za-z])\d+(?:\.\d+)?")
SERIOUS = ("HIGH_RISK", "CAUTION")


def serious_facts(facts: str) -> list[tuple[str, str]]:
    """(severity, first number) of every HIGH_RISK or CAUTION fact that has a value to look for."""
    found = []
    for line in facts.splitlines():
        match = re.match(r"- \[(\w+)\]", line)
        if match and match.group(1) in SERIOUS:
            # The first value that is not a small whole number (those are counts and list numbers, as in services/ai_guard.py).
            numbers = [n for n in NUMBER.findall(line[match.end() :]) if "." in n or float(n) > 10]
            if numbers:
                found.append((match.group(1), numbers[0]))
    return found


def coverage(text: str, facts: str) -> dict[str, list[int]]:
    """{severity: [covered, total]}: a serious fact is covered when its first number is in the text."""
    present = set(NUMBER.findall(text))
    out = {s: [0, 0] for s in SERIOUS}
    for severity, number in serious_facts(facts):
        out[severity][1] += 1
        out[severity][0] += number in present
    return out


def banned_in(text: str, facts: str) -> list[str]:
    allowed = {m.lower() for m in wording._BANNED.findall(facts)}
    return [m for m in wording._BANNED.findall(text) if m.lower() not in allowed]


def judge(
    case: dict,
    text: str,
    reasons: list[str],
    seconds: float,
    tokens: int,
    rss: float | None,
) -> dict:
    """One row: what was written, what reached the doctor, and every measure."""
    facts = case["facts"]
    rule_text = case["content"]["key_findings"]["text"]
    delivered = rule_text if reasons else text
    return {
        "patient": case["patient"],
        "raw": text,
        "reasons": reasons,
        "primary_reason": reasons[0] if reasons else "",
        "passed": not reasons,
        "delivered_source": "rules" if reasons else "medgemma",
        "words": len(text.split()),
        "invented_numbers_raw": len(numbers_not_in_source(text, facts)),
        "invented_numbers_delivered": len(numbers_not_in_source(delivered, facts)),
        "banned_words_raw": len(banned_in(text, facts)),
        "banned_words_delivered": len(banned_in(delivered, facts)),
        "coverage_raw": coverage(text, facts),
        "coverage_delivered": coverage(delivered, facts),
        "seconds": round(seconds, 1),
        "tokens": tokens,
        "rss_gb": rss,
    }


def run_rules() -> dict:
    rows = [judge(c, c["content"]["key_findings"]["text"], [], 0.0, 0, None) for c in load_cases()]
    return {"config": "rules", "rows": rows}


async def run_model(version: str, threads: int, context: int) -> dict:
    cases = load_cases()
    process, load_seconds = start(threads, context)
    server = psutil.Process(process.pid)
    rows = []
    try:
        for case in cases:
            started = time.perf_counter()
            written = await wording.write_paragraph(
                case["facts"],
                prompt=wording.PROMPTS[version],
                base_url=f"http://127.0.0.1:{PORT}",
            )
            seconds = written.result.server_seconds or (
                time.perf_counter() - started
            )  # not wall-clock: a laptop can sleep mid-run
            text = wording.clean(written.raw)
            row = judge(
                case,
                text,
                written.reasons,
                seconds,
                written.result.completion_tokens,
                round(server.memory_info().rss / 1e9, 2),
            )
            rows.append(row)
            print(
                f"{version} {case['patient']}: {'PASS' if row['passed'] else 'fallback ' + ','.join(row['reasons'])} ({row['seconds']} s)",
                flush=True,
            )
        info = server.memory_info()
        peak = getattr(info, "peak_wset", info.rss) / 1e9
    finally:
        process.terminate()
        process.wait(timeout=30)
    return {
        "config": version,
        "when": datetime.now().isoformat(timespec="seconds"),
        "threads": threads,
        "context": context,
        "load_seconds": round(load_seconds, 1),
        "peak_memory_gb": round(peak, 2),
        "rows": rows,
    }


def aggregate(result: dict) -> dict:
    rows = result["rows"]
    n = len(rows)
    reasons: dict[str, int] = {}
    first: dict[str, int] = {}
    for row in rows:
        for code in row["reasons"]:
            reasons[code] = reasons.get(code, 0) + 1
        if row["primary_reason"]:
            first[row["primary_reason"]] = first.get(row["primary_reason"], 0) + 1

    def cover(key: str, severity: str) -> str:
        covered = sum(r[key][severity][0] for r in rows)
        total = sum(r[key][severity][1] for r in rows)
        return f"{covered}/{total}"

    seconds = [r["seconds"] for r in rows]
    passed = sum(r["passed"] for r in rows)
    return {
        "config": result["config"],
        "cases": n,
        "passed": passed,
        "fallback": n - passed,
        "pass_rate": round(100 * passed / n, 1),
        "reasons_all": reasons,
        "reasons_first": first,
        "invented_numbers_raw": sum(r["invented_numbers_raw"] for r in rows),
        "cases_with_invented_numbers_raw": sum(r["invented_numbers_raw"] > 0 for r in rows),
        "invented_numbers_delivered": sum(r["invented_numbers_delivered"] for r in rows),
        "banned_words_raw": sum(r["banned_words_raw"] for r in rows),
        "banned_words_delivered": sum(r["banned_words_delivered"] for r in rows),
        "coverage_high_risk_delivered": cover("coverage_delivered", "HIGH_RISK"),
        "coverage_caution_delivered": cover("coverage_delivered", "CAUTION"),
        "coverage_high_risk_raw": cover("coverage_raw", "HIGH_RISK"),
        "coverage_caution_raw": cover("coverage_raw", "CAUTION"),
        "seconds_mean": round(statistics.mean(seconds), 1),
        "seconds_min": min(seconds),
        "seconds_max": max(seconds),
        "peak_memory_gb": result.get("peak_memory_gb"),
        "context": result.get("context"),
        "threads": result.get("threads"),
    }


def load_results() -> list[dict]:
    """The rules-only baseline and each saved model run, with coverage recomputed from the stored paragraphs."""
    cases = {c["patient"]: c for c in load_cases()}
    results = [run_rules()]
    for version in ("v1", "v2"):
        path = RESULTS / f"summary_bench_{version}.json"
        if path.exists():
            result = json.loads(path.read_text(encoding="utf-8"))
            for row in result["rows"]:
                case = cases[row["patient"]]
                delivered = case["content"]["key_findings"]["text"] if row["reasons"] else row["raw"]
                row["coverage_raw"] = coverage(row["raw"], case["facts"])
                row["coverage_delivered"] = coverage(delivered, case["facts"])
            results.append(result)
    return results


def percent(part: int, total: int) -> str:
    return f"{part}/{total} ({100 * part / total:.0f}%)" if total else "0/0"


def write_report() -> None:
    results = load_results()
    stats = [aggregate(r) for r in results]
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / "summary_benchmark.json").write_text(
        json.dumps({"summary": stats, "results": results}, indent=2), encoding="utf-8"
    )
    with (RESULTS / "summary_benchmark_cases.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            [
                "config",
                "patient",
                "passed",
                "reasons",
                "delivered",
                "words",
                "invented_numbers_raw",
                "banned_words_raw",
                "seconds",
                "tokens",
            ]
        )
        for result in results:
            for r in result["rows"]:
                writer.writerow(
                    [
                        result["config"],
                        r["patient"],
                        r["passed"],
                        "+".join(r["reasons"]),
                        r["delivered_source"],
                        r["words"],
                        r["invented_numbers_raw"],
                        r["banned_words_raw"],
                        r["seconds"],
                        r["tokens"],
                    ]
                )
    keys = [
        "config",
        "cases",
        "passed",
        "fallback",
        "pass_rate",
        "reasons_all",
        "invented_numbers_raw",
        "invented_numbers_delivered",
        "banned_words_raw",
        "banned_words_delivered",
        "coverage_high_risk_delivered",
        "coverage_caution_delivered",
        "seconds_mean",
        "seconds_max",
        "peak_memory_gb",
        "context",
    ]
    with (RESULTS / "summary_benchmark_summary.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(keys)
        for s in stats:
            writer.writerow([json.dumps(s[k]) if isinstance(s[k], dict) else s[k] for k in keys])

    by = {s["config"]: s for s in stats}
    model = [s for s in stats if s["config"] != "rules"]
    lines = [
        "# MedGemma summary wording: benchmark (synthetic data only)",
        "",
        "Model: `google/medgemma-1.5-4b-it`, 4-bit (Q4_K_M, llama.cpp b13077), CPU only, temperature 0. "
        "Laptop: Intel Core i5-8350U (4 cores), 15.8 GB RAM. 12 synthetic patients (42 generated reports, `icse_samples/`); "
        "the facts are the real rule-built facts of the summary. Same checks and same request settings for every row; only the "
        "instructions differ between v1 and v2. A paragraph that fails a check is replaced by the rule sentence, as in the app.",
        "",
        "## 1. Does the paragraph reach the doctor? (pass and fallback, with the reasons)",
        "",
        "| Wording | Passed (AI paragraph shown) | Fallback (rule sentence kept) | Why paragraphs were rejected (a paragraph can fail several checks) |",
        "|---|---|---|---|",
    ]
    for s in model:
        why = (
            ", ".join(
                f"{wording.MESSAGES[c].replace('the AI wording ', '')} {n}"
                for c, n in sorted(s["reasons_all"].items(), key=lambda kv: -kv[1])
            )
            or "none"
        )
        lines.append(
            f"| {LABELS[s['config']]} | {percent(s['passed'], s['cases'])} | {percent(s['fallback'], s['cases'])} | {why} |"
        )
    lines += [
        "",
        "## 2. Safety and quality",
        "",
        "| Wording | Invented numbers in the raw paragraph | Invented numbers that reach the doctor | Banned words in the raw paragraph | Banned words that reach the doctor | HIGH_RISK facts with their value in the key findings | CAUTION facts with their value |",
        "|---|---|---|---|---|---|---|",
    ]
    for s in stats:
        lines.append(
            f"| {LABELS[s['config']]} | {s['invented_numbers_raw']} (in {s['cases_with_invented_numbers_raw']} paragraph(s)) | {s['invented_numbers_delivered']} | "
            f"{s['banned_words_raw']} | {s['banned_words_delivered']} | {s['coverage_high_risk_delivered']} | {s['coverage_caution_delivered']} |"
        )
    lines += [
        "",
        "Coverage counts a serious (HIGH_RISK or CAUTION) fact as covered when its first value appears in the key findings that reach the doctor. "
        "The rule sentence only counts and names conditions, so it covers none: the values are in the Abnormal results section. "
        "Every fallback uses the rule sentence, so coverage of a fallback is the rule sentence's.",
        "",
        "## 3. Speed and memory (laptop; the Contabo server needs its own measurement)",
        "",
        "| Wording | Seconds per summary (mean, fastest, slowest) | Server peak memory | Context |",
        "|---|---|---|---|",
    ]
    for s in model:
        lines.append(
            f"| {LABELS[s['config']]} | {s['seconds_mean']} ({s['seconds_min']} to {s['seconds_max']}) | {s['peak_memory_gb']} GB | {s['context']} tokens, {s['threads']} threads |"
        )
    lines += ["| Rules only (no model) | 0 | none | |", ""]
    if "v1" in by and "v2" in by:
        a, b = by["v1"], by["v2"]
        lines += [
            "## 4. What the new instructions changed",
            "",
            f"- Paragraphs shown to the doctor: {a['passed']}/{a['cases']} before, {b['passed']}/{b['cases']} after.",
            f"- Invented numbers in the raw paragraphs: {a['invented_numbers_raw']} before, {b['invented_numbers_raw']} after (none reached the doctor either way).",
            f"- Banned words in the raw paragraphs: {a['banned_words_raw']} before, {b['banned_words_raw']} after.",
            f"- Seconds per summary: {a['seconds_mean']} before, {b['seconds_mean']} after.",
            "",
        ]
    lines += [
        "## 5. Raw paragraphs, to read",
        "",
        "Synthetic data. Pass or the reasons it was rejected, then the model's own words.",
        "",
    ]
    for result in results:
        if result["config"] == "rules":
            continue
        lines += [f"### {LABELS[result['config']]}", ""]
        for r in result["rows"]:
            lines += [
                f"- **{r['patient']}**: {'passed' if r['passed'] else 'rejected (' + ', '.join(r['reasons']) + ')'}",
                f"  > {r['raw'][:700]}",
            ]
        lines.append("")
    lines += [
        "## Limits",
        "",
        "- 12 patients from one synthetic generator: the numbers show how the pipeline behaves, not how a model performs on real "
        "reports, and a difference of one or two paragraphs is not a significant result.",
        "- The checks decide what a doctor sees. They cannot tell whether a safe-looking paragraph is a good summary; a clinician "
        'must read the paragraph, which is why every one carries the label "AI-generated (MedGemma), not clinically validated".',
        "- Speed and memory are for this laptop. The server's numbers are measured only after a deploy is approved.",
        "",
    ]
    TABLE.write_text("\n".join(lines), encoding="utf-8")
    draw_chart(stats)
    print(
        f"Wrote {TABLE.relative_to(ROOT)}, {CHART.relative_to(ROOT)} and the CSV files in {RESULTS.relative_to(ROOT)}."
    )


def draw_chart(stats: list[dict]) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    model = [s for s in stats if s["config"] != "rules"]
    if not model:
        return
    colours = {
        "cut_off": "#9ca3af",
        "notes": "#f59e0b",
        "format": "#a78bfa",
        "copies_facts": "#38bdf8",
        "invented_numbers": "#ef4444",
        "severity_changed": "#fb7185",
        "unlisted_names": "#0ea5e9",
        "banned_words": "#f97316",
        "too_long": "#84cc16",
        "too_short": "#14b8a6",
    }
    fig, axes = plt.subplots(1, 3, figsize=(15, 6.2), gridspec_kw={"width_ratios": [1.5, 1, 1]})
    names = ["Old instructions (v1)" if s["config"] == "v1" else "New instructions (v2)" for s in model]

    ax = axes[0]
    ax.bar(
        names,
        [s["passed"] for s in model],
        color="#16a34a",
        label="Passed: AI paragraph shown",
    )
    bottoms = [s["passed"] for s in model]
    codes = sorted({c for s in model for c in s["reasons_first"]})
    for code in codes:
        values = [s["reasons_first"].get(code, 0) for s in model]
        ax.bar(
            names,
            values,
            bottom=bottoms,
            color=colours.get(code, "#6b7280"),
            label=f"Fallback: {code.replace('_', ' ')}",
        )
        bottoms = [b + v for b, v in zip(bottoms, values, strict=True)]
    ax.set_ylim(0, model[0]["cases"] + 1)
    ax.set_ylabel(f"Summaries (of {model[0]['cases']})")
    ax.set_title("Passed or fallback, and the first reason")
    ax.legend(fontsize=7, loc="upper center", bbox_to_anchor=(0.5, -0.1), ncol=2, frameon=False)

    ax = axes[1]
    width = 0.35
    labels = ["Invented numbers\n(raw)", "Banned words\n(raw)", "Reaching the\ndoctor"]
    for i, s in enumerate(model):
        values = [
            s["invented_numbers_raw"],
            s["banned_words_raw"],
            s["invented_numbers_delivered"] + s["banned_words_delivered"],
        ]
        ax.bar(
            [x + (i - 0.5) * width for x in range(3)],
            values,
            width,
            label=names[i],
            color=["#f59e0b", "#2563eb"][i % 2],
        )
    ax.set_xticks(range(3), labels)
    ax.set_title("Invented numbers and banned words")
    ax.legend(fontsize=8)

    ax = axes[2]
    ax.bar(
        names,
        [s["seconds_mean"] for s in model],
        color=["#f59e0b", "#2563eb"][: len(model)],
    )
    for i, s in enumerate(model):
        ax.text(
            i,
            s["seconds_mean"] + 1,
            f"{s['seconds_mean']} s\npeak RAM {s['peak_memory_gb']} GB",
            ha="center",
            fontsize=8,
        )
    ax.set_ylabel("Seconds per summary (mean)")
    ax.set_title("Speed on the laptop (4 cores, CPU)")
    ax.set_ylim(0, max(s["seconds_mean"] for s in model) * 1.3)
    fig.suptitle(
        "MedGemma 1.5 4B (Q4_K_M) writing the key-findings paragraph: 12 synthetic patients",
        fontsize=12,
    )
    fig.tight_layout()
    CHART.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(CHART, dpi=150)


def keep_awake(on: bool) -> None:
    """Windows: ask the system not to sleep while a run is going (ES_CONTINUOUS, plus ES_SYSTEM_REQUIRED while on)."""
    if sys.platform == "win32":
        import ctypes

        ctypes.windll.kernel32.SetThreadExecutionState(0x80000001 if on else 0x80000000)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=("run", "report"))
    parser.add_argument("--version", choices=("v1", "v2"))
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--context", type=int, default=2048)
    args = parser.parse_args()
    if args.command == "report":
        write_report()
        return
    if not args.version:
        parser.error("run needs --version v1 or v2")
    keep_awake(True)  # a laptop that sleeps mid-run would count the sleep as writing time
    try:
        result = asyncio.run(run_model(args.version, args.threads, args.context))
    finally:
        keep_awake(False)
    RESULTS.mkdir(exist_ok=True)
    path = RESULTS / f"summary_bench_{args.version}.json"
    path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    s = aggregate(result)
    print(
        f"\n{args.version}: {s['passed']}/{s['cases']} passed; reasons {s['reasons_all']}; mean {s['seconds_mean']} s; peak {s['peak_memory_gb']} GB. Saved {path.relative_to(ROOT)}"
    )


if __name__ == "__main__":
    main()
