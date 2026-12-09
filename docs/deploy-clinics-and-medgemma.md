# Live deploy: clinic directory and MedGemma (prepared, NOT run)

Nothing here has been run on the live server. Every step needs your approval first. Server: Contabo, `root@77.216.194.65`, stack in
`/opt/nora`, database on Neon (production branch). Hostnames: `77.216.194.65.sslip.io` and `api.77.216.194.65.sslip.io`.

## 0. Merge order (tested, nothing merged yet)
1. `feature/clinic-directory` into `dev`: merges cleanly.
2. `feature/medgemma-icse` into `dev` (after step 1): **one conflict, in `AGENTS.md`**: both branches added a row to the same table, before
   `| Doctor verification |`. Keep both rows. `.env.example`, `backend/config.py`, `deploy/env.production.example` and `lib/types.ts` were changed by
   both and merge by themselves.
3. Tried in a throwaway branch (the merged result): backend 1824 tests pass, ruff and the website type-check are clean, one migration head (0026),
   `MEDGEMMA_ENABLED` defaults to off and `SHOW_DEMO_DOCTORS` to on.
4. On the merged `dev`, run once more: backend `pytest`, the acceptance suite (a scratch database, `DISABLE_PAID_SERVICES=1`), the browser tests for
   home visits, the clinic list, the doctor summary and the privacy page. Only then consider pushing or deploying.

Merge `dev` into `main` only after the live check in step 6 below.

## 1. Before anything else: two backups (do both, in this order)
1. **Neon backup branch.** In the Neon console, create a **new** branch from the production branch, named for today
   (for example `backup-before-clinics-medgemma-YYYY-MM-DD`). The earlier `backup-before-deploy` branch is older than the data created since.
   The app keeps using the production branch.
2. **Contabo snapshot.** In the Contabo customer panel open the server and create a snapshot (menu name can differ: Snapshots / Backups).
   Write down the time. A snapshot covers the stack, the uploads and the Caddy certificates.

Write the two names or times in your notes. If a step goes wrong: Neon: restore from the backup branch; Contabo: restore the snapshot.

## 2. Send the merged source and rebuild (the same manual deploy as on 6 December)
From the repo root on your computer, on the merged `dev`:
```
git archive --format=tar dev -- . ":!mobile" ":!notebooks" ":!docs" ":!tests" ":!icse_samples" ":!ocr_samples" ":!scripts/mscie_bench" ":!scripts/ocr_bench" ":!scripts/icse_bench" ":!scripts/plain_bench" ":!backend/tests" > nora-src.tar
ssh root@77.216.194.65 "rm -rf /opt/nora/src && mkdir -p /opt/nora/src"
ssh root@77.216.194.65 "tar -xf - -C /opt/nora/src" < nora-src.tar
ssh root@77.216.194.65 "bash /opt/nora/src/deploy/manual-deploy.sh"
```
The API applies migration 0026 (additive, one new table) when it starts. Check:
`https://api.77.216.194.65.sslip.io/health` shows `"models":"ready"`, `/health/database` is connected, the website loads.
The model container is **not** started by this (it needs the profile, step 4). `SHOW_DEMO_DOCTORS` defaults to on: demo doctors stay in the home-visit choice (section 3) and can accept requests; set it to 0 in `/opt/nora/.env` to hide them later.

## 3. Load the clinic listings into Neon (run by you; the CSV never goes to git or the server)
```
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py import --dry-run
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py import --target neon --yes
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py status --target neon
```
Expect 423 listings. This reads `NEON_DATABASE_URL` from your own `.env`; I never see it. Roll back with `remove --target neon --yes`.
Check on the live site: sign in as a patient, `/emergency`, fill the form, "I will choose a doctor": the three sections show, with the real listings in the middle.

## 4. Turn MedGemma on (separate step, only after steps 2 and 3 are checked)
**Step 4 paused on 9 Dec 2026: the VPS hard-rebooted twice during the model upload; MedGemma runs locally only until the cause is found.**
1. Check the privacy page `https://77.216.194.65.sslip.io/privacy`: the section "AI-written summaries (MedGemma)" and its two Google links are there
   (they are part of the code deployed in step 2). Real users should not see MedGemma output before this page is live.
2. Copy the model (2.49 GB) and compare checksums:
   ```
   ssh root@77.216.194.65 "mkdir -p /opt/nora/models"
   scp backend/models/medgemma/medgemma-1.5-4b-it-Q4_K_M.gguf root@77.216.194.65:/opt/nora/models/
   sha256sum backend/models/medgemma/medgemma-1.5-4b-it-Q4_K_M.gguf        (on your computer, Git Bash)
   ssh root@77.216.194.65 "sha256sum /opt/nora/models/medgemma-1.5-4b-it-Q4_K_M.gguf"
   ```
3. On the server, `nano /opt/nora/.env` and set `MEDGEMMA_ENABLED=1` (no other line changes).
4. `ssh root@77.216.194.65 "bash /opt/nora/src/deploy/manual-deploy.sh"` again: it adds the `medgemma` profile by itself when `MEDGEMMA_ENABLED=1`.
5. Watch the first summaries: `docker stats --no-stream` (the `llm` container must stay under 5.5 GB; the API and website about 1 GB),
   `docker compose --env-file .env --env-file .deploy.env --profile medgemma logs --tail=30 llm`, and `free -h` (swap should stay almost unused).
6. As a doctor with an access grant (a test patient), open a summary: "Summary is being written", then the labelled paragraph in about a minute. Time it.
   The live speed is **not measured yet**; expect 40 to 120 seconds.
7. Back out at any time: set `MEDGEMMA_ENABLED=0` in `/opt/nora/.env` and run the deploy script again (the summary goes back to rule-based wording; the
   container can be stopped with `docker compose --profile medgemma stop llm`).

## 5. Mobile app
The new doctor-choice sections and the join button are not in any APK. Build a new one (`docs/mobile-release.md`, "Evaluation APK").

## 6. After the live check
Everything in steps 2 to 4 works and is noted: only then merge `dev` into `main` and push both. The deploy workflow in `.github/workflows/deploy.yml` runs on
pushes to `main` but needs its secrets first (`docs/deployment.md`); until those exist a push to `main` only fails at the SSH step.

## Reminders
- Backups first (step 1): a new Neon branch **and** a Contabo snapshot.
- Never run tests against Neon. Never print the Neon string, `HF_TOKEN` or any password. `HF_TOKEN` is not needed on the server (the model file is copied, not downloaded there).
- Licence: hosting MedGemma for users counts as distribution under Google's Health AI Developer Foundations terms: keep the privacy-page links live while it is on.
