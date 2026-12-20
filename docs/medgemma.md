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
| `MEDGEMMA_ENABLED` | `0` | `1` makes the summary use MedGemma. The model is local, not a paid service, so it works with `DISABLE_PAID_SERVICES=1` (all paid services off) |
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

## Benchmark (for the report)

![MedGemma summary benchmark: pass and fallback with the first reason, invented numbers and banned words, speed and memory](figures/medgemma_summary_benchmark.png)

### Method
- **What is tested:** the wording of the physician summary's Key findings paragraph, the only thing MedGemma writes. Entity extraction
  and flags are rule-based and are not part of this test.
- **Data:** 12 synthetic patients (42 generated reports, `icse_samples/`). Each case is built with the app's own code: the rule-based
  extractor reads the reports, the summary builder makes the facts, and `services/icse/wording.facts()` lists what the model may reword.
  No real patient and no identity is involved.
- **Model and machine:** `google/medgemma-1.5-4b-it`, Q4_K_M, llama.cpp b13077, CPU only, temperature 0, context 2048, 4 threads, on a
  laptop (Intel i5-8350U, 4 cores, 15.8 GB RAM, no GPU).
- **Two instruction sets, one validator:** v1 is the earlier wording's instructions; v2 is the improved set (rules, a style example given
  as an earlier exchange, "write only the paragraph"). Both run through the same checks and the same request settings (stops at the first
  blank line, at most 170 tokens), so only the instructions differ. A paragraph that fails any check is replaced by the rule sentence, as in the app.
- **Measures:** pass and fallback rate with every reason; invented numbers and banned words in the raw paragraph and in what reaches
  the doctor; coverage of serious findings (HIGH_RISK and CAUTION facts whose first value appears in the key findings the doctor sees);
  seconds per summary (the server's own timing) and the server's peak memory.
- **Reproduce:** `benchmark_summary.py run --version v1`, `run --version v2`, then `report` (table, CSVs and chart). Raw paragraphs are in
  `scripts/icse_bench/MEDGEMMA_SUMMARY_RESULTS.md`; data in `scripts/medgemma/results/`.

### Results
| | Rules only (no model) | MedGemma, old instructions (v1) | MedGemma, new instructions (v2) |
|---|---|---|---|
| AI paragraph reached the doctor | not applicable | 5 of 12 (42%) | 6 of 12 (50%) |
| Fallback to the rule sentence | 12 of 12 | 7 of 12 (58%) | 6 of 12 (50%) |
| Why paragraphs were rejected (a paragraph can fail several checks) | | copied the facts 5, cut off 4, list or formatting 2, changed severity 1 | copied the facts 2, cut off 2, changed severity 2, unlisted test or condition 2, invented number 1 |
| Invented numbers in the raw paragraph / reaching the doctor | 0 / 0 | 0 / 0 | 4 (in 1 paragraph) / 0 |
| Banned words (normal, safe, advice) in the raw paragraph / reaching the doctor | 0 / 0 | 0 / 0 | 0 / 0 |
| HIGH_RISK facts with their value in the key findings | 0 of 5 | 1 of 5 | 1 of 5 |
| CAUTION facts with their value in the key findings | 0 of 52 | 7 of 52 | 14 of 52 |
| Seconds per summary (mean, fastest to slowest) | 0 | 39.0 (16.1 to 63.3) | 39.3 (19.3 to 54.3) |
| Server peak memory | none | 4.52 GB | 4.71 GB |

### Reading
- **Nothing unsafe reached the doctor.** In both runs every invented number, invented name and changed severity was caught by a check and
  replaced by the rule sentence. The checks are what make the model usable; the model alone is not.
- **The new instructions helped a little, not decisively.** One more paragraph out of 12 passed (6 against 5). The problems the instructions
  targeted fell: copying the facts line by line (5 to 2), text cut off (4 to 2), lists and formatting (2 to 0). Serious findings with their
  value in the paragraph rose from 8 to 15 of 57.
- **New problems appeared and one old one remains.** Two paragraphs named a finding that belongs to the style example, not to the patient
  (for example a potassium result the patient does not have), and one used the example's numbers. These are caught, but they show a 4B model
  leaking its example. Two paragraphs made a finding sound more serious than the rules rated it.
- **Half of the summaries still fall back to the rule sentence**, so in practice a doctor gets an AI paragraph about every second time, after
  about 40 seconds, and the rule sentence otherwise. The rule sentence only counts and names conditions; it never gives values.
- **Cost:** about 4.5 to 4.7 GB of memory and about 40 seconds per summary on this laptop, in the background.

### Limits
- **Small and synthetic.** 12 patients from one generator written by the same authors as the extractor. A difference of one or two
  paragraphs is not a significant result, and the rates say how the pipeline behaves, not how the model performs on real reports.
- **The checks cannot judge quality.** They stop invented numbers, invented names, changed severity, copying and formatting problems. A paragraph
  that passes can still be a poor summary, which is why every paragraph carries "AI-generated (MedGemma), not clinically validated" and a
  clinician must read it.
- **No further instruction tuning on these 12 cases.** More rounds would risk fitting the wording to this set; any further change should be
  judged on new cases.
- **4-bit against full precision** was not compared (the full-precision model does not fit in this laptop's free memory).
- **Speed and memory are the laptop's.** The Contabo server (4 vCPU, 8 GB) is not measured.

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

## Reading pictures (X-rays and photos of reports)

`google/medgemma-1.5-4b-it` can look at pictures, but llama.cpp needs a second file, the **vision projector** (`mmproj`), next to
the weights. It is built once from the same official weights (never committed, never in an image):

1. `backend\venv\Scripts\python.exe <llama.cpp b13077 source>\convert_hf_to_gguf.py backend\models\medgemma\medgemma-1.5-4b-it\hf --mmproj --outtype f16 --outfile backend\models\medgemma\mmproj-medgemma-1.5-4b-it-f16.gguf` (851 MB).
2. Start the server with it: `llama-server -m medgemma-1.5-4b-it-Q4_K_M.gguf --mmproj mmproj-medgemma-1.5-4b-it-f16.gguf --host 127.0.0.1 --port 8080 -c 4096 -t 4 --parallel 1 --cache-ram 0`. `GET /props` must show `"vision": true`.
3. **Live server:** copy the projector to `/opt/nora/models/`, then add `--mmproj /models/mmproj-medgemma-1.5-4b-it-f16.gguf` to the `llm` command in `deploy/docker-compose.yml`, raise `-c` to 4096 and `mem_limit` to 6000m (already done in the compose file), and set `MEDGEMMA_ENABLED=1` in `/opt/nora/.env`. Do the copy first: the server will not start if the file named by `--mmproj` is missing, which would also stop the summary paragraph.

How an upload is routed (`services/image_reading.py`, `routers/reports.py`):

| File | Route |
|---|---|
| PDF, Word, or a photo OCR read well (25 or more letters and digits and 120+ or a score of 0.70+) | text pipeline only |
| photo OCR read poorly | text pipeline, plus MedGemma reads the picture (`transcribe`); the patient may copy its text into the editor after checking it |
| the patient chose "X-ray", or OCR found almost no text | picture only (`xray`): no text summary, `ocr_status` is `IMAGE` |

Pictures are turned upright from EXIF, converted to RGB (HEIC is already stored as JPEG) and cut to 2000 px for OCR and 1024 px for
the model (`services/image_prep.py`); contrast is raised only for a flat photo, never for an X-ray. The request is an OpenAI-style
`image_url` data URI in the user message, with the system prompt "You are an expert radiologist." for X-rays. The reading runs in a
background worker (CPU: about 1 to 2 minutes for an X-ray, 2 to 3 for a page of text) and is stored in
`structured_data_json.image_reading` (`queued`, `reading`, `ready`, `rejected`, `failed`, `unavailable`). An X-ray answer is shown only
if it has no definite-diagnosis or prescription wording (a disclaimer such as "cannot confirm" is fine); it is labelled "AI observation – not a
diagnosis" and always ends with a doctor-review line. It is not fed into the clinical summary or the medication check. Only lengths and
seconds are logged. The model is a general vision model, not a validated radiology tool.
