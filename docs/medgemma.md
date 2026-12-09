# MedGemma for the physician summary (ICSE FE-2)

MedGemma (`google/medgemma-1.5-4b-it`, 4-bit) writes the **Key findings paragraph** of the clinical summary in plain language.
It runs on our own server, never an outside service. **Off by default** (`MEDGEMMA_ENABLED=0`): with it off nothing here is
called and the summary is exactly what it was.

## What it may and may not do
- It only rewords facts the rules already put in the summary. Entity extraction and every flag and severity stay rule-based
  (FE-1, FE-3). Entity suggestions by MedGemma are a later step and are not built.
- Patient identity is removed from the facts before the model sees them (`services/privacy.py`); it never sees report titles or text.
- Its paragraph is shown only if every check passes (`services/icse/medgemma_wording.py`): not cut off, no notes or word count, no list
  or markdown, not the facts copied line by line, **no number that is not in the facts**, **no test, condition or medicine that is not
  in the facts**, no "high-risk"/"mild" unless the rules rated it so, no "normal", "safe" or advice, a sensible length.
  Otherwise the rule-built sentence stays and the reason (and codes) are stored with the summary.
- Every paragraph carries **"AI-generated (MedGemma), not clinically validated"** and the usual advisory note.
- An entity a model suggests (BioBERT now, MedGemma later) is never a finding: one helper, `is_model_suggestion`, decides, and a test
  fails if any file compares an entity's method with a model's name on its own.

## How the doctor sees it
Regenerating stores the rule-built summary at once. The doctor sees **"Summary is being written"** (a status line and a badge) with the
rule sentence, and the page asks again every 5 seconds until the paragraph is ready, rejected (with the reason) or failed (with the
reason). A background worker (one job at a time) does the writing; unfinished jobs are queued again after a restart. The status is
stored in the version's own JSON (`key_findings.ai`), so there is no migration.

## Settings
| Setting | Default | Meaning |
|---|---|---|
| `MEDGEMMA_ENABLED` | `0` | `1` makes the summary use MedGemma (a test run with `DISABLE_PAID_SERVICES=1` ignores it) |
| `MEDGEMMA_URL` | `http://127.0.0.1:8080` | the llama.cpp server; refused unless it is this machine, a private address or a one-word container name |
| `HF_TOKEN` | empty | read only by `scripts/medgemma/download_model.py`, to fetch the gated weights; never printed, logged or committed |

## Setting it up on a computer
1. Accept the Health AI Developer Foundations terms on https://huggingface.co/google/medgemma-1.5-4b-it with your account, then put `HF_TOKEN` in the root `.env`.
2. `backend\venv\Scripts\python.exe scripts\medgemma\download_model.py` (8.6 GB of official weights into `backend/models/medgemma/`, git-ignored).
3. Convert and quantize with llama.cpp (release `b13077`, official Windows CPU build unpacked to `backend/models/llama.cpp/`):
   `convert_hf_to_gguf.py <weights folder> --outfile medgemma-1.5-4b-it-bf16.gguf --outtype bf16`, then
   `llama-quantize medgemma-1.5-4b-it-bf16.gguf medgemma-1.5-4b-it-Q4_K_M.gguf Q4_K_M` (2.49 GB). The conversion is text-only.
4. Start `llama-server -m medgemma-1.5-4b-it-Q4_K_M.gguf --host 127.0.0.1 --port 8080 -c 2048 -t 4 --parallel 1 --cache-ram 0`,
   set `MEDGEMMA_ENABLED=1`, start the API.

`--cache-ram 0` matters: without it the server keeps every past prompt in RAM (memory grew from 4.5 to 6.1 GB over 12 summaries).

## Measured on the laptop (Intel i5-8350U, 4 cores, no GPU, Q4_K_M, context 2048, 4 threads)
| | |
|---|---|
| Model load | about 7 s |
| Memory | 4.3 GB after loading, about 4.5 to 4.7 GB during use (flat with `--cache-ram 0`) |
| One summary | 16 to 63 s, mean 39 s (about 600 to 1,000 tokens in, up to 170 out) |
| Reading the prompt / writing | about 20 to 29 / 5.5 to 6.3 tokens a second |

The Contabo server (4 vCPU, 8 GB) is **not measured**: expect similar speed and the same memory, with about 1 GB already used by the
API and website. The compose profile limits the model container to 5.5 GB and 3 CPUs.

## Benchmark
`scripts/icse_bench/MEDGEMMA_SUMMARY_RESULTS.md` (table), `docs/figures/medgemma_summary_benchmark.png` (chart) and the CSV and JSON
in `scripts/medgemma/results/`. Reproduce: `benchmark_summary.py run --version v1`, `... v2`, then `... report`. 12 synthetic patients;
old instructions 5/12 paragraphs passed, new instructions 6/12; no invented number and no banned word ever reached the doctor.
This is a small synthetic set: it shows how the pipeline behaves, not how the model performs on real reports.

## Rolling it out to the live server (only when approved)
1. New Neon backup branch and a Contabo snapshot first. No migration is needed.
2. Copy the model file: `scp backend/models/medgemma/medgemma-1.5-4b-it-Q4_K_M.gguf root@<server>:/opt/nora/models/` (create the folder first).
3. In `/opt/nora/.env` set `MEDGEMMA_ENABLED=1`. Start the model with `docker compose --env-file .env --env-file .deploy.env --profile medgemma up -d`.
4. Watch `docker stats` for the first summaries (memory should stay under 5.5 GB) and time one summary. Turn it off again with `MEDGEMMA_ENABLED=0`.
5. Before turning it on for real users, **link the Health AI Developer Foundations terms** (https://developers.google.com/health-ai-developer-foundations/terms)
   and the prohibited-use policy from the privacy page: hosting the model for users counts as distribution under those terms.

## Licence notes (a reading of the terms, not legal advice)
- MedGemma is under the Health AI Developer Foundations terms: gated, accepted per account and per model. The terms neither grant nor
  ban commercial use, require the use restrictions to be passed on to users, and forbid any use that could make Google a medical-device
  manufacturer. The model card says outputs are not intended to directly inform diagnosis or patient management and need independent
  verification. This use is a physician-facing rewording of rule-found facts, labelled, and read by a human.
- The 4-bit file is a converted copy (a "Model Derivative"): it stays on our machines and is never committed or put in an image.
