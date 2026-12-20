# Nora MedLink: Implementation Brief for Claude Code

You are continuing development of **Nora MedLink**, a final-year project (BS Data Science, COMSATS Islamabad) by Erha Rafiq and Momna Javed. It is an academic prototype of an AI-assisted healthcare platform: unified patient health records, AI clinical summaries, advisory medication-safety alerts, doctor search and booking, home visits, and symptom-to-specialist guidance.

The project is roughly 30% implemented. Your job is to take it further in **phases**, one phase at a time, stopping for review after each.

---

## 1. How to work

- **Start every phase with a plan.** Read the relevant code, list the files you'll change and the approach, then **stop and wait for approval** before editing.
- **One phase per branch** (`phase-0-security`, `phase-1-consolidate`, ...). Small, focused commits with clear messages.
- **Read `AGENTS.md` first.** This repo uses **Next.js 16**, which has breaking changes. Check `node_modules/next/dist/docs/` before writing Next-specific code (route handlers, params, caching).
- **Dev environment is Windows.** Give commands in PowerShell-compatible form.
- **Never commit secrets.** Never print, read aloud, or copy values from `.env` / `backend/.env`. Only edit `*.env.example` files, and only with placeholder values.
- **Never destroy data.** Migrations must be additive. Do not drop tables or columns without asking. Do not run `prisma migrate reset` or anything equivalent.
- **Don't break what works.** OCR upload, AI report summaries, department tiles, reminders, vitals, and the doctor-unlocks-patient-dashboard-via-OTP flow all work today. Keep them working.
- **Verify before claiming done.** Run `npm run lint`, `npm run build`, and the backend tests. Show the output. If something can't be tested locally, say so plainly.
- **When unsure, ask.** Especially about anything listed under "Open decisions" below.

---

## 2. Current state (after Phase 0, Phase 1 and Modules 1 to 8, and the structured record and audit log)

### Real stack
| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, Tailwind |
| Backend | **FastAPI** in `backend/` using **SQLAlchemy**: the only backend. Next.js keeps a same-origin proxy (`app/api/backend/[...path]`), thin auth proxies (`app/api/auth/login`, `signup`) and `app/api/drug-check` (old OpenFDA lookup, used by no page; superseded by `services/mscie/openfda.py`, kept until the team approves deleting it) |
| Database | PostgreSQL. Schema = SQLAlchemy models + **Alembic** migrations (`backend/migrations/`, head `0025`; see `alembic current`), applied by `alembic upgrade head` at startup. Migrations are additive. **No Prisma** (removed in Phase 1) |
| OCR | Local OCR in FastAPI by default: PDF text layers, then RapidOCR 3 with PP-OCRv5 (ONNX, CPU, models cached in `backend/models/`) for scans and photos, rebuilt into table rows; numbers scored under 0.90 are listed to check against the original. OCR.space was removed. No Tesseract anywhere |
| AI | One AI_API_KEY (Gemini, OpenAI or Claude), rule-based fallback when no key, BioBERT NER (`d4data/biomedical-ner-all`). Identifiers removed before prompts leave the server; AI summaries with numbers not in the report are rejected. Patient-facing summaries and alerts use everyday words (`services/plain_language.py`, demo dictionary awaiting clinician review) |
| Data | Knowledge bases are CSV tables (`backend/services/knowledge/data/`, data card and sources), loaded with pandas, validated with pandera in tests; rapidfuzz medicine search; DDInter 2.0 interaction pairs (160,235, CC BY-NC-SA 4.0) behind the curated rules; evaluation notebooks (`notebooks/`, scikit-learn, matplotlib) on synthetic data |
| Config and hosting | One root `.env` (template `.env.example`); Render monorepo blueprint `render.yaml` (free plan: no disk, BioBERT off) |
| Auth | 15-minute JWT + rotating refresh token from FastAPI, held only in HttpOnly cookies set by the Next.js server (never in JavaScript or `localStorage`); FastAPI role dependencies (`require_patient`, `require_doctor`, admin) on every protected endpoint |
| Tests | `backend/tests/` (pytest, no database or network), `tests/acceptance_test.py` (route authentication, ownership, access grants, medication safety) and `tests/e2e/` (Playwright, desktop and 390px). Run the backend and tests with `DISABLE_PAID_SERVICES=1` so no AI, OCR.space, openFDA or Stripe call is made |

There is **no** Flutter app and **no** Node gateway, despite what the design documents say. Don't create them.

### Module status
| # | Module | Status | Notes |
|---|---|---|---|
| 1 | Auth & profiles | Done | Cookie sessions with rotating refresh tokens, email confirmation and forgot-password by Resend email (`docs/email.md`), PMDC verification, profile management for every role, doctor profile with weekly availability and fee, admin approve/reject of doctors. Details in `docs/modules.md` |
| 2 | Unified health records | Mostly done | Reports, vitals and medicine schedules as before, plus structured allergies, diagnoses and long-term conditions (`patient_health_entries`, patient and granted doctor can edit, read by the medication check) and the audit log (`audit_logs`; admin filter view, patient access history). **Missing:** versioning of entries, logging of the patient's own uploads and logins Body weight and height (phase 6, supervisor requirement for the 100% milestone): dated `patient_body_measurements` history (kg or lb in, kg stored; height cm), entered by the patient or a granted doctor; the patient edits only their own readings, a doctor only the ones they entered, all changes audited and the patient told; ranges 2 to 350 kg and 40 to 250 cm, no default weight. BMI with WHO bands (no adult category under 18 or when pregnant; the doctor view carries the WHO 2004 Asian-population note). Weight-change flags use White 2012 AND/ASPEN chronic-illness criteria for loss (5 % in 1 month, 7.5 % in 3, 10 % in 6, 20 % in 1 year); gain uses the same numbers as an app rule (demo); wording "for physician review". Weight older than 90 days (30 under 18) is stale, an app rule (demo) in `config.py`. Pregnancy status is a real field (set by patient or granted doctor, a "pregnant" status expires after 10 months). Migrations 0021 and 0022. **Missing:** nothing further for this requirement |
| 3 | Clinical summary (ICSE) | Done (prototype) | Rule-based entity extraction (medicines, conditions, allergies, labs with negation and family history), flags with sources from shared lab rules (`services/lab_rules.py`), versioned clinical summaries with fingerprints (migration 0009) that regenerate when reports change, AI wording of key findings only behind a number guard. Patients see health flags in everyday words; doctors see the clinical summary with a version picker. Demo knowledge base, not clinically reviewed Body measurements section (latest weight and height with dates and who entered them, BMI, trend, weight-change flags, pregnancy status; "Weight not recorded" under Missing data); weight, height and pregnancy are part of the version fingerprint (`SUMMARY_VERSION` 2). The AI only rewords and never interprets them |
| 4 | Medication safety (MSCIE) | Done (prototype) | Deterministic engine (`services/mscie/`) over CSV rules: allergy and cross-reactivity, interactions, duplicate classes, contraindications by condition and lab (eGFR, potassium), dose limits, previous reactions. Ranked alternatives (weighted score, each re-checked for the patient), openFDA label text as evidence only. Doctor prescribing panel with a live check; high-risk alerts need a written reason (logged in `safety_overrides`); the patient sees confirmed prescriptions read-only. The patient's own medicine check runs on the same engine; the LLM no longer changes a status. Evaluated in `notebooks/03_mscie_evaluation.ipynb` (synthetic scenarios). Demo knowledge base, not clinically reviewed Weight-based dose checks (`dose_limits_per_kg.csv`, demo knowledge base verified by the team against FDA labels: paracetamol, amoxicillin, azithromycin, ibuprofen, cefixime; tiers by age and weight, yellow cautions and red limits, `weight_doses.py`). With no or stale weight only the per-kg part is skipped ("weight needed for dose check") and the absolute maximums are still checked. Cockcroft-Gault is shown next to eGFR for information only and never changes an alert |
| 5 | Doctor search & booking | Done | Filters, weekly availability and bookable slots, no double booking (unique index plus checks), reschedule and cancel, ratings, in-app confirmations and 24 h / 1 h reminders. Email and SMS are not configured |
| 6 | Home visit | Done (prototype) | On-demand home visits for non-emergencies (phase 7, migration 0023): emergency gate first, auto or chosen doctor, 2-minute offers, tracked steps, doctor's summary, browser location only. See "Home visits (Module 6)" below. No payment, no map, no computed ETA |
| 7 | Symptom → specialist | Done (prototype) | `/symptoms`, `POST /symptoms/check` open to visitors: rule-based red-flag detector (emergency notice, no booking), fixed specialty mapping from CSV tables, verified doctors ranked by next opening, rating and fee; sessions saved for admin counts. English only, demo knowledge base, no LLM |
| 8 | Payments | Done (prototype, Stripe test mode) | Doctors set a consultation fee; patients pay on Stripe Checkout; only Stripe's signed webhook marks a payment PAID or REFUNDED. Cancelling a paid appointment requests a full refund (REFUND_PENDING, REFUND_FAILED visible); printable receipt; no partial refunds, no admin refund screen, home visits cannot be paid yet |
| 10 | Cycle tracking | Done (prototype) | Opt-in menstrual cycle tracker for female patients only (`patient_profiles.gender`), migration 0028 (`cycle_settings`, `cycle_periods`, `cycle_day_logs`). Rules in `services/cycle_rules.py` (weighted average of the last 6 cycles, cycles under 15 or over 90 days ignored, ovulation = next period - 14 days, fertile window -5 to +1, FIGO 2018 warnings in advisory wording), data handling in `services/cycle_tracker.py`, 9:00 Asia/Karachi reminder loop in `services/cycle_reminders.py` (neutral text "You have a cycle tracking update."). Server-side privacy: 403 for everyone but a female patient (overview says `available:false`), no admin route, a doctor gets a summary only with an active grant AND the patient's `share_with_doctors` switch (off by default), every view audited, nothing ever sent to an AI or outside service, "Delete all cycle data" erases everything and is audited. Pregnancy status pauses predictions, warnings and reminders. Web `/dashboard/patient/cycle`, doctor summary card in the patient file, mobile `CycleScreen` (Health area). Rules written from the spec, not from the draft zip, which was not available |
| 11 | Health tracker (BP, sugar, weight/BMI) | Done (prototype) | Flo-style upgrade of the vitals and body measurements: today card with a quick log, sugar tagged by context, 7/30/90 day trends with averages, highest/lowest and share in range, rule-based advisory warnings (ACC/AHA 2017, ADA, WHO Asian BMI, 5 % weight change in 30 days; two readings in a row unless urgent), pregnancy note, 9:00 Asia/Karachi reminders she chooses, a sharing switch (default on) that gates every doctor view, audited, delete-all. Migration 0029 (local database verified; Neon only after a backup). Rules written from the spec in `services/vitals_rules.py`. Web `/dashboard/patient/vitals`, mobile `features/tracker`. |
| 9 | Admin panel | Done | Overview stats, doctor verification, symptom checker counts and the audit log view (filter by action, role and patient). Payment confirmation was removed on purpose |

### Dashboards
- **Patient:** `/dashboard/patient` (`components/patient/PatientWorkspace.tsx`): reports and upload, BP/sugar log, weight, height and pregnancy status, today's detailed vitals, medicines and reminders with browser pop-ups, appointments, health flags in everyday words, prescriptions from doctors (read-only), and the one-time doctor access code. `/dashboard` redirects here.
- **Diagnoses and tests (Part C, migration 0036):** a doctor with an active grant writes a diagnosis (draft or published, each save a new version) and suggests tests; the patient reads them on `/dashboard/patient/diagnoses` and `/tests`, can mark a test done or upload its result (linked to My reports), and confirms before any medicine goes into reminders. Details: AGENTS.md row "Diagnoses and tests". File attachments on a diagnosis are not built.
- **Doctor:** `/dashboard/doctor` is a set of pages (sidebar `lib/doctor-nav.ts`, shared layout `components/dashboard/doctor/DoctorFrame.tsx`): Home tiles, `/appointments`, `/patients` (code unlock, list), `/patients/[id]` with tabs (Overview, Vitals, Medicines, Reports, Consultation, Diagnoses, Tests), `/reports`, `/home-visits`. Content: code unlock, appointments, **home visits** (waiting requests, visits in progress, past visits), patient file (vitals, reports, medicines, clinical summary, weight and height, prescribing with the medication-safety check) while a grant is active, end consultation, and a read-only list of requests from before the home-visit service. Home-visit settings (switch, radius, base location) are on `/profile`. `/doctor-dashboard` redirects here.
- Both show only real data, with empty states when there is none.

### Home visits (Module 6): approved decisions and what was built

Built on `phase-7-home-visits` (migration 0023, replacing the older proposal in `docs/proposals/module-6-home-visits.md`).

1. **Matching, both modes.** Auto (default, ride-hailing style): eligible doctors are ranked by proximity 0.4, specialty match 0.25, availability 0.2 and suitability 0.15; the best is offered the request with a 2-minute window, then the next on a decline or timeout, up to 5 doctors, then "no doctor found". First accept wins, enforced by a conditional UPDATE and partial unique indexes (one pending offer per request, one active visit per doctor). Choose a doctor: the patient sends the request to one doctor from the list (10-minute window, an app rule (demo)). Weights and the home-visit suitability table are CSVs with a source note (`HOME-DEMO`), a demo knowledge base.
2. **Eligibility.** The doctor is approved and active, switched home visits on, has a base location and a service radius (1 to 50 km), the request lies inside it (straight line), the listed specialty is for home visits and matches the reason (or is a General Physician), the doctor is not on another visit or holding another unanswered offer, and the doctor's own weekly hours cover now or the next 2 hours.
3. **Payment:** not in this module.
4. **ETA:** only a number the doctor types when marking "on my way", shown as "doctor's estimate". No computed ETA and no moving pin.
5. **Record access:** only through the one-time code. Accepting a visit grants nothing. The visit summary (findings, advice, follow-up) is saved on the visit and shown to the patient in their home-visit history.
6. **Location: browser Geolocation only.** No map, tiles, geocoding, routing or key. The patient taps "Use my current location" (accuracy shown, approximate places flagged) or types latitude and longitude; a request cannot be sent without a place. The address is typed in words and never geocoded. Doctors set a base location the same way. Coordinates are validated on the server (latitude -90 to 90, longitude -180 to 180). Distance is Haversine, "straight-line distance", rounded to 0.5 km for a doctor before accepting; never road distance or travel time. Browser location needs HTTPS or localhost, and on a computer it can be approximate.
7. **Old `emergency_bookings` rows** are untouched and read-only, shown as "recorded before the home-visit service". Nothing was copied.
8. **Safety.** The red-flag detector and an 11-question checklist run before anything is saved or any doctor is shown: a hit returns only "Call 1122 or go to the nearest emergency department." and saves nothing. A reason that points to a specialty outside the suitability table gets a "book a clinic appointment" answer. A doctor can refer to emergency care at any live step (`referred_emergency`, audited, the patient sees the 1122 notice).
9. **States:** offered, accepted, en_route, arrived, completed, closed (doctor's summary); cancelled, declined, no_doctor_found, expired, referred_emergency. One function enforces the order (`services/home_visits/states.py`, a unit test for every state and role pair); each step has its own timestamp, an audit row and in-app notifications for the patient or the doctor (none holds the reason or the address). A doctor's cancel before arrival is the one backward step (accepted or en_route back to offered, by the doctor only). Offers that time out are settled by a worker loop in `main.py` and by any read of the visit.
10. **Privacy.** The offered doctor sees the reason and a rounded distance, not the name, phone or address. The matched doctor sees name, phone, written address and coordinates only while the visit is live; an ended visit keeps the name and the summary (an app rule: data minimisation). Patients never get coordinates; an administrator sees them through an audited view (`home_visit.admin_view`).
11. **Demo data (replaced).** The first demo seed, `scripts/home_visit_demo.py` with sixteen `[DEMO]` doctors across Islamabad (F-6, F-7, F-8, F-10, F-11, G-6, G-9, G-10, G-11, G-13, I-8, I-10, E-11, Blue Area, DHA Phase 2, Bahria Town; approximate hand-picked coordinates, made-up fees, mostly General Physicians plus a few specialists), approved, home visits on, open all day. They carry the PMDC-verified badge so the lists look as they will with real doctors, with `pmdc_note` "DEMO account: not checked on the PMDC register." and every name starting "[DEMO]". Local database only unless `--remote` is passed (a database such as Neon; the host is not printed). `seed` also refreshes accounts from an earlier run. `remove` deletes only accounts matching both the email pattern and the name prefix and keeps patients' visits.
12. **Known limits.** Availability comes from the doctor's weekly hours; an appointment already booked in those hours is not looked at. One live request per patient. **A doctor who cancels** needs a reason from a fixed list (doctor unwell, urgent case elsewhere, too far, patient could not be reached, other: no free text, so the audit log holds no medical text). Before "arrived" the request goes back to matching (status offered again, switched to auto, the doctor and the estimate cleared) and is offered to the next ranked doctor, never the one who cancelled, within the same 5 offers in all (the cancelled offer counts); the patient is told "Your doctor cancelled, finding another doctor." and the request ends as "no doctor found" if nobody is left. After "arrived" a doctor's cancel ends the visit as cancelled. The reason is written to the audit log (`home_visit.cancel`, "before arrival: ..." or "after arrival: ..."). A patient can still cancel until the doctor arrives. The ranking uses straight-line distance, so a doctor across a barrier may be farther by road. English only. Browser location can be wrong on a computer; the patient can type coordinates. **The suitability table, ranking weights and safety checklist are not yet reviewed by a clinician** (demo knowledge base). The demo dataset's neighbourhood coordinates are typed in by hand (about 1 to 2 km accurate), its names, fees, languages and ratings are made up, and none of it is clinical data.
13. **Doctor gender, home-visit fee and the demo marker (migration 0024, additive).** `doctor_profiles` gains `gender` (female or male, set in the doctor's profile), `home_visit_fee` (whole PKR, set with the home-visit settings), `is_demo` and `pmdc_source` (register, admin or demo seed); `home_visit_requests` gains `preferred_gender`. A patient can ask for a female or a male doctor: matching only ranks doctors of that gender, every later offer of the request respects it (a request that nobody of that gender takes ends as no doctor found, it never falls back to the other gender), and the doctor directory has the same filter. The choice list shows gender, the home-visit fee (the consultation fee when none is set, never an invented one), the PMDC badge and a small "demo" label for demo doctors.
14. **Demo dataset (replaces the first seed).** `scripts/demo_dataset.py` (`estimate`, `seed`, `status`, `remove`; `--target local|neon`; `--reset`; `--yes`) builds one seeded, idempotent, clearly marked synthetic dataset: 600 home-visit doctors (Islamabad 150, Rawalpindi 120, Lahore 80, Karachi 80, Peshawar 40, Faisalabad 30, Multan 30, Quetta 25, Sialkot 25, Hyderabad 20; specialties General Physician 300, Pediatrician 90, Dermatologist 60, Gastroenterologist 55, Endocrinologist 50, Psychiatrist 45; real neighbourhoods with hand-typed approximate centroids, 5 to 20 km radius, varied weekly hours with about 10% switched off and 18% on duty around the clock), 500 patients, 2,000 appointments with 1,649 payments and 583 ratings, 1,000 text-only lab reports from the synthetic report generator run through the app's own rule checks, 2,057 vitals, 566 medicines with 400 reminders, and 294 home visits in every status except offered (an offer lives two minutes), with offers, step times, audit rows and notifications that mirror the real workflow. About 23,000 rows, about 13 MB, so a database with the schema (about 11 MB) ends near 24 MB of the 512 MB free tier. Ratings exist only where a completed appointment was rated, so most doctors have none ("no ratings yet"), never an invented one.
15. **Simulated PMDC verification of demo doctors.** Names start `[DEMO]`, emails end `@demo.noramedlink.test`, PMDC numbers are 7-digit from 9900001 with the province ending (-P Punjab and Islamabad, -S Sindh, -N Khyber Pakhtunkhwa, -B Balochistan). Numbers from 9,900,000 up are refused at signup (backend and `lib/pmdc.ts`, with tests). The seed marks each demo doctor approved and `pmdc_verified`, records the source "demo seed", writes two audit rows by the demo admin (`admin.doctor_approve`, `admin.pmdc_manual`) so the simulated admin step is visible, and the badge shows a small "demo" label. The PMDC register lookup skips demo doctors (outcome "demo"). The reserved range starts at 9,900,000, not at 99001-P, because 5- and 6-digit numbers are ones the register may hold.
16. **Demo logins and the Neon database.** The seed writes three demo logins (patient, doctor, admin) with random passwords to the git-ignored `.env` as `DEMO_<TARGET>_<ROLE>_PASSWORD` (never printed or committed). `.test` is a reserved domain that the e-mail validator refuses, so the sign-in form alone accepts this one demo domain; signup and every other form still refuse it, and no mail is ever sent to a demo address. **Remove or rotate the demo admin password after final evaluation** (`remove` deletes the demo accounts, or reset the password of `admin@demo.noramedlink.test`). The Neon direct connection string is `NEON_DATABASE_URL` in `.env`; only a command run with `--target neon` reads it, `DATABASE_URL` stays on the local database, and the test suites never run against Neon (they refuse any database that is not on localhost).
17. **Doctor directory with many doctors.** The directory used to load the first 100 doctors alphabetically and filter them afterwards, so with more than 100 doctors most were unreachable by any search. The filters that need only a doctor's own profile (text, specialty, city, consultation type, gender, PMDC, fee) now run in the database before anything is loaded, the symptom checker loads only doctors of the suggested specialties, and the 100-result cap is applied after sorting. Rating, availability and sort still run on the matching doctors.

### Known problems

**Resolved in Phase 0 and Phase 1**
1. ~~Insecure routes taking identity from `?userId=` or the body~~: identity comes only from the verified token; the affected Next routes were ported to FastAPI or removed, and the acceptance tests cover them. Doctor access needs an active grant; OTP unlock is limited to 5 failures per 15 minutes.
2. ~~Two backends, one database~~: FastAPI is the only backend, Alembic owns the schema, Prisma is gone. `MedicalRecord`/`MedicalDocument` were reconciled into `patient_reports` (migration 0008). The tables missing from `create_all` databases (`medicine_reminders`, `patient_vitals`, `reminder_logs`) now have models and migrations.
3. ~~Committed runtime files~~: `*.log` is ignored and untracked; `eng.traineddata` was removed with `tesseract.js`.
4. ~~Duplicate UIs~~: `app/dashboard/page.tsx` and `app/doctor-dashboard/page.tsx` were merged into `/dashboard/patient` and `/dashboard/doctor` and replaced by redirects.
5. ~~OCR documented as Tesseract; uploads failed silently~~ *(found and fixed on `ui-refresh`)*. The README said reports were read with Tesseract (pytesseract + OpenCV, `TESSERACT_CMD`), but no code ever used Tesseract: the backend's only OCR was OCR.space, and no key was configured. Every upload therefore failed while looking successful: `201 Created`, `ocr_status = FAILED`, the error message ("OCR_SPACE_API_KEY is missing...") stored as the report's **summary**, `validation_status` left at the column default **SAFE** (shown as safe / "No rule alerts"), and a dashboard toast saying "OCR and AI summary were saved". Fixed: local OCR (PDF text layers, then RapidOCR) with OCR.space only when a key is set; an unreadable file is saved as `NOT_VALIDATED` with no summary, and the toast and report page say why; older failed reports are shown the same way; the README describes the real pipeline. OCR quality is being benchmarked on `ocr-quality`.

**Still open**
1. **Two vitals tables.** `vitals` (free-text BP + sugar, written by the patient dashboard's vitals form, read by the doctor's patient file) and `patient_vitals` (detailed readings, shown as "Today's Vitals"; no form writes it). Merge them in a later phase.
2. **`medical_documents` is a dead, read-only table.** Its rows were copied into `patient_reports`; SQLAlchemy rejects any write to it. It is kept, not dropped, and `medical_ai_analyses.medical_record_id` still references it.
3. **`reminders` table has no UI.** The free-text reminder form was dropped in Phase 1; the rows and the FastAPI `/reminders` endpoints remain.
4. ~~Emergency requests are never assigned to a doctor~~ *(replaced)*: the home-visit service (phase 7) matches doctors for non-emergencies. `POST /emergency/requests` and the old `emergency_bookings` rows remain, read-only, and are used by no page.
5. **Patient sub-routes are not separate views.** `/dashboard/patient/records`, `/upload`, `/summary`, `/profile` and `/ocr-results` all render the full workspace (`initialView` is ignored), though the landing page links to them.
6. **Doctor overview lists are capped** (30 appointments, 12 earlier home requests, 40 reports), and the stat cards count those lists.
7. **Leftover client code:** `app/payments` and `app/summarize` still gate on `localStorage.userId` (not sent to the server); a few `lib/api.ts` methods (`patientOverview`, `addReminder`) have no caller; `npm run lint` shows 9 unused-variable warnings.
8. ~~JWT in `localStorage`~~ *(fixed)*: tokens live in HttpOnly cookies, the access token lasts 15 minutes and a rotating refresh token renews it (reuse revokes the session).

---

## 3. Architecture decision (already made)

**FastAPI is the single backend.** It issues the JWTs, has proper role dependencies (`require_patient` etc.), and all AI code is Python.

- New business logic goes into FastAPI routers.
- Next.js API routes become **thin authenticated proxies** (see `app/api/backend/[...path]/route.ts` and `lib/backend-auth-proxy.ts`), or are removed once the frontend calls FastAPI through the proxy.
- **SQLAlchemy models are the source of truth for the schema.** Prisma is retired once no route depends on it.
- Migrations: introduce **Alembic** with a baseline matching the current live database, then stop relying on `create_all` / `ensure_schema_compatibility` for schema changes.

---

## 4. Safety rules for all medical features

These are project requirements (scope limitations LI-1 and LI-5), not suggestions:

- The system is **advisory only**. No output may diagnose, prescribe, or state that a medicine is definitely safe. Use wording like "potential interaction", "for physician review".
- **Deterministic rules decide risk; the LLM only explains.** An LLM response must never raise or lower a safety status on its own. If the knowledge base has no data, say "no data", not "safe".
- **Red-flag symptoms get a hard emergency redirect.** Show "Call 1122 or go to the nearest emergency department" and **do not** offer booking or home visits for that request.
- Every AI output shown to a user carries a short "AI-generated, advisory, verify with a clinician" note.
- Log physician overrides of safety alerts with a required justification.
- Only verified doctors are discoverable by patients.

---

## 5. Phases

### Phase 0: Security hygiene *(do this first)*

1. Create `lib/server-auth.ts` exporting `requireUser(request, allowedRoles?)`, which verifies the Bearer JWT (reuse the verification logic in `lib/patient-session.ts`), loads the user, and returns `401` (no/invalid token) or `403` (wrong role).
2. Patch every route listed under "Known problems → 1" to use it. The user ID must come **only** from the verified token. Remove `?userId=` handling.
3. Update frontend callers (`app/dashboard/page.tsx`, `app/doctor-dashboard/page.tsx`, `app/admin/page.tsx`, `app/emergency/page.tsx`, `app/payments/*`, etc.) to send `Authorization: Bearer <token>` using `getSession()` from `lib/auth.ts`, and stop sending `userId`.
4. Ownership checks: a patient can only touch their own records; a doctor can only see a patient's data while an active `PatientDashboardAccess` grant exists; admin routes require role `admin`.
5. Add `*.log` to `.gitignore` and `git rm --cached` the tracked log files. Check whether `eng.traineddata` is actually loaded by `tesseract.js` before touching it; if it's needed, leave it and tell me.
6. **Acceptance tests** in `tests/acceptance_test.py` (a small HTTP test script, extended as routes move to FastAPI):
   - No token → 401 on every patched route.
   - Patient token on an admin route → 403.
   - Patient A cannot read or delete Patient B's records.
   - Doctor without an access grant cannot read a patient's dashboard.

#### Phase 0: approved decisions (already agreed with the team)

- Also patch these routes, with these roles:
  - `ocr/extract`, `ai/analyze-report`: any signed-in user
  - `dashboard/access-otp`: patient only
  - `doctor/access/unlock`, `doctor/access/end`: doctor only
- Signup and login routes stay public: users have no token before signing up.
- `eng.traineddata` stays where it is. *(Phase 1: removed once `tesseract.js` was dropped. Correction: OCR runs in FastAPI through OCR.space only; the backend has no Tesseract code.)*
- Tests may create temporary `phase0-test-` users in the dev database, on these conditions:
  - Before creating anything, confirm `DATABASE_URL` points to localhost (parse and check the hostname only; never print the value).
  - Cleanup runs in a teardown/finally block, so it happens even when tests fail.
  - Delete only `phase0-test-` users and their related rows, nothing else.
- Work on a `phase-0-security` branch in the real git clone, never in a ZIP download.
- Roles: the system has exactly three roles (patient, doctor, admin), as defined in the SDS. There is no pharmacist role; do not add one.

### Phase 1: Consolidate onto FastAPI

1. Produce an inventory table: every `app/api/**` route → does an equivalent FastAPI endpoint exist? → action (proxy / port / delete). Show it to me before changing anything.
2. Port missing logic to FastAPI **one feature area per commit** (vitals, reminders, payments, admin, doctor access, emergency, medical records).
3. Reconcile duplicate models (e.g. `MedicalRecord` vs `MedicalDocument`) with a data-preserving migration. Propose the mapping first.
4. Add Alembic with a baseline of the current schema.
5. Once no route imports `@/lib/prisma`, remove Prisma (dependency, `prisma/`, `prisma.config.ts`, `lib/prisma.ts`) in a separate, clearly-labelled commit.
6. Everything that worked before must still work. List what you manually verified.

#### Phase 1 notes (found during Phase 0)

- **Missing tables.** A database created by FastAPI's `create_all` lacks three tables that the Prisma schema defines: `medicine_reminders`, `patient_vitals`, `reminder_logs`. The Next routes `patient/vitals`, `patient/vitals/today`, `patient/vitals/trends`, `reminders/create`, `reminders/today`, `reminders/[id]/mark-taken`, `reminders/[id]/skip` and `ai/chat` use them and fail on such a database. Resolve this in the inventory (step 1) and the Alembic baseline (step 4): either add SQLAlchemy models for them or port/remove those routes.
- **Schema drift between Prisma and SQLAlchemy.** Phase 0 found that SQLAlchemy lacked the `(doctor_id, patient_id)` unique constraint on `patient_dashboard_access` (now added to the model). Databases created before that fix need it applied once. When building the Alembic baseline, compare all Prisma `@@unique` / `@@index` declarations with the live schema.

### Phase 2: Patient-facing modules *(Momna's modules)*

**2a. Symptom → specialist mapper (Module 7, FR-13.x)**
- FastAPI router `backend/routers/symptoms.py` + page `app/symptoms/page.tsx`.
- Step 1, **red-flag detector** (pure Python, no LLM): keyword/phrase rules for chest pain, difficulty breathing / shortness of breath, stroke signs (face drooping, slurred speech, one-sided weakness), severe bleeding, loss of consciousness, seizures, suicidal thoughts, severe allergic reaction, high fever in infants. Any hit → emergency redirect response, no specialist list.
- Step 2, **specialty mapping**: a rule table mapping symptom keywords to a fixed list of specialties. Optionally use the LLM as a classifier constrained to that fixed list; if the LLM returns anything outside the list, fall back to General Physician.
- Step 3, **ranked doctors**: query verified doctors by specialty; rank by specialty match, availability, rating, fee. Link directly to booking (FR-13.4).
- Save each session (input, red-flag result, specialty, timestamp) for the admin stats.
- Unit tests, including: `"Chest pain, dizziness, shortness of breath"` → **emergency redirect** (not "Cardiologist, Medium"), `"itchy rash on arm for a week"` → Dermatology, `"fever and sore throat for 2 days"` → General Physician.

**2b. Doctor search (FR-3.x, FR-11.x)**
- Filters: specialty, city, fee range, minimum rating, available today, consultation mode (video / in-person / home visit). Partial, case-insensitive name/specialty matching. Verified doctors only. Filters combine without resetting each other.

**2c. Appointments (FR-4.x, FR-12.x)**
- Doctor availability model (weekly slots). Only free slots are selectable. Prevent double-booking with a DB unique constraint on (doctor, start time) plus a server-side check.
- Reschedule and cancel in the UI; past appointments move to "Past" automatically.
- In-app notifications on booking, reschedule, and cancel (the `Notification` model exists).

**2d. Home visit engine (Module 6)**
- **Done in phase 7** (see "Home visits (Module 6)" in section 2 for the approved decisions; the map-provider note below was replaced by browser location only). Replace `EmergencyBooking` with a `HomeVisitRequest` flow. Keep old emergency data readable; propose the migration first.
- States: `requested → accepted → en_route → arrived → completed`, plus `cancelled` / `declined`. Enforce valid transitions server-side.
- Doctors opt in to home visits and set a service radius. Match by distance (Haversine on stored coordinates), specialty, and availability.
- ~~Location uses the existing `NEXT_PUBLIC_MAP_PROVIDER=mock` path by default; Google Maps only when a key is configured.~~ *(replaced: browser Geolocation only, no map provider)*
- Run the red-flag detector on the patient's reason at request time; red flags block the request and show the emergency redirect.

### Phase 3: Clinical safety modules *(Erha's modules)*

**3a. Structured health record fields**
- Add structured `allergies`, `diagnoses`, and `chronic_conditions` for patients (tables, not free text), editable by the patient and by doctors with an active access grant.

**3b. MSCIE: doctor-side prescription safety (Module 4, FR-10.x)**
- `Prescription` + `PrescriptionItem` models; doctors draft a prescription for a patient during an active access grant.
- Before confirmation, run checks:
  - **Drug normalisation** with RxNorm (RxNav `rxcui` lookup) so brand/generic names match.
  - **Drug–drug interactions** from a curated local rules table (`backend/data/interactions.csv`: drug A, drug B, severity, mechanism, advice), seeded with common, well-documented pairs (e.g. warfarin + NSAIDs, metformin + iodinated contrast, ACE inhibitors + potassium-sparing diuretics, SSRIs + MAOIs). Mark it clearly as a demo knowledge base. Do **not** use the NLM RxNav drug-interaction API; it was discontinued in 2024.
  - **Label cross-check** via OpenFDA drug labels (`drug_interactions`, `contraindications` sections), reusing `app/api/drug-check` logic moved into FastAPI.
  - **Allergy conflicts** against the structured allergies from 3a.
- Alerts show severity (colour-coded per UI-6: green / yellow / red), reason, source, and curated safer alternatives where the table has them.
- Physician can accept an alternative or **override with a required justification**; overrides go to the audit log.
- Change the existing patient-side check so the LLM only adds explanation text and can no longer change the status.

**3c. Audit log (FR-8.3, FR-14.3)**
- `AuditLog` model (actor, role, action, target type/id, timestamp). Record: record views/edits, access grants, prescription confirmations, overrides, admin actions. Admin page to filter and view.

### Phase 4: Finish and document

- Payments: keep a sandbox/manual provider working end to end (create → pending → paid / refunded, invoice view). No real gateway unless asked.
- Push notifications only if FCM keys are configured; otherwise in-app only. The phone app's push (mobile phase 9) follows this: it is sent through the Expo push service, only when `PUSH_ENABLED=1`, and Android delivery needs the FCM credentials set up in Expo; the lock screen text is generic.
- Tests: backend pytest suite for auth, ownership, red flags, interaction rules, and state transitions.
- Update `README.md` (setup, env vars, run commands).
- Write `docs/DOCS_VS_CODE.md`: a table of every place the SRS/SDS describes something different from the code (e.g. Flutter, Node gateway, Kubernetes), so the team can update the documents.

---

## 6. Open decisions (ask before implementing)

- **Pharmacist role.** The SRS describes a pharmacist collaborating in consultations; the Scope document and the SDS do not include it. Do not add a pharmacist role until the team confirms.
- **Payment gateway.** JazzCash / Easypaisa integration only if explicitly requested.
- **Removing old UIs.** Don't delete `app/dashboard/page.tsx` or `PatientWorkspace.tsx`; propose a merge plan instead.

---

## 7. First task

Begin with **Phase 0**. Read `AGENTS.md`, `lib/patient-session.ts`, `lib/auth.ts`, and the 15 routes listed above. Then reply with your plan (files to change, the `requireUser` design, how the frontend will send the token, and the test approach) and **wait for my approval** before editing.
