# AGENTS.md: Nora MedLink

Instructions for AI coding agents (Claude Code, Codex, Cursor, etc.) working in this repository.
Human contributors should read it too. The detailed phase plan lives in `docs/claude-code-brief.md`.

<!-- BEGIN:nextjs-agent-rules -->
## This is NOT the Next.js you know

This repo uses **Next.js 16**, which has breaking changes (route handlers, params, caching, config).
APIs, conventions and file structure may differ from your training data. Before writing any
Next-specific code, read the relevant guide in `node_modules/next/dist/docs/` and heed deprecation notices.
<!-- END:nextjs-agent-rules -->

---

## 1. Project

**Nora MedLink** is a final-year project (BS Data Science, COMSATS Islamabad, 2023–2027) by
Erha Rafiq and Momna Javed, supervised by Ms. Sadia Maryam. It is an **academic prototype** of an
AI-assisted healthcare platform: unified patient health records with OCR, AI clinical summaries,
advisory medication-safety alerts, doctor search and booking, home visits, and symptom-to-specialist
guidance.

It is **not** a certified medical device. Every medical feature is advisory only (see section 6).

| Owner | Modules |
|---|---|
| Momna Javed | Phase 2: symptom → specialist mapper, doctor search, appointments, home visits |
| Erha Rafiq | Phase 3: structured health records, prescription safety (MSCIE), audit log |

---

## 2. Stack (verified, not what the design docs say)

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS, lucide-react, Poppins (next/font) |
| Charts | recharts, as quiet companions to tables (no 3D, no WebGL) |
| Backend | **FastAPI** (the only backend), SQLAlchemy 2 ORM, slowapi rate limiting, ruff |
| Database | PostgreSQL; schema managed by **Alembic** migrations |
| Medication safety | MSCIE (`services/mscie/`): deterministic rules from CSV tables (interactions, contraindications, allergy cross-reactivity, dose limits, duplicate classes, alternatives, ranking weights) decide every alert; Behind the curated interaction rules: 160,235 rated pairs from DDInter 2.0 (`services/mscie/ddinter.py`, CC BY-NC-SA 4.0, academic use only), used for gaps and whenever they rate a pair higher. openFDA label text is shown as supporting evidence only and never changes an alert. High-risk alerts need a written reason to confirm, stored in `safety_overrides` |
| Data | Knowledge bases are CSV files in `services/knowledge/data/` (data card `README.md`, sources in `sources.csv`), loaded with pandas and validated with pandera in the tests; medicine search uses rapidfuzz. Evaluation notebooks in `notebooks/` (scikit-learn, matplotlib; `requirements-ds.txt`). The knowledge bases are demo data, not clinically reviewed |
| Auth | FastAPI issues a 15-minute JWT (HS256) and a rotating refresh token (7 days, stored hashed in `refresh_tokens`). **The browser never holds either**: the Next.js server keeps them in HttpOnly, SameSite cookies (`nora_at`, `nora_rt`; `lib/server-session.ts`, `app/api/auth/*`), adds the access token to calls it forwards, and renews it from the refresh cookie when it expires. A reused refresh token revokes its whole session. Only the user's profile is in `localStorage`. `proxy.ts` sends visitors with no session cookie from signed-in areas to `/login?next=`; `GuestOnly` sends an already signed-in person from login, sign-up and forgot-password to their dashboard; `SessionWatcher` clears a profile whose session is gone (and signs out other tabs); public pages (landing, about, 404) always show the signed-out header; sign-out waits for the server before navigating |
| Payments | Stripe Checkout (hosted page) at the doctor's consultation fee; only Stripe's signed webhook marks a payment paid (`services/payments.py`). No JazzCash, Easypaisa or manual confirmation |
| Email | Resend (`services/email_client.py`; key in your own `.env` only, never committed or pasted into a chat): sign-up confirmation link, forgot-password 6-digit code, password-changed notice, appointment confirmation / move / cancel emails and a 5-minute reminder for patient and doctor. Appointment emails are queued with the booking (`email_outbox`) and sent by a worker loop in `main.py`, not a cron job; codes are stored as keyed hashes. Only confirmed addresses get appointment email; reminders can be switched off in `/profile`. No email holds a reason for a visit or any record content. Off with no key and in test runs (`DISABLE_PAID_SERVICES=1`); test accounts never receive mail. See `docs/email.md` |
| Body measurements | Dated weight (kg, lb converted) and height (cm) history in `patient_body_measurements`, entered by the patient or a doctor with an active grant (`services/body_measurements.py` rules, `services/body_record.py`, `routers/body_measurements.py`); there is no default weight. A patient edits only their own readings, a doctor only ones they entered; every change is audited. BMI (WHO bands, none under 18 or when pregnant, Asian-population note for doctors), weight-change flags (White 2012 AND/ASPEN for loss, same numbers as an app rule (demo) for gain), weight and creatinine staleness windows (`weight_max_age_days_*` and `creatinine_max_age_days` in `config.py`, app rules (demo)), Cockcroft-Gault (display only, never changes an alert). Pregnancy status is its own field (`services/pregnancy.py`, a "pregnant" status expires after `pregnancy_status_max_months`). Weight feeds MSCIE per-kg dose checks (`services/mscie/weight_doses.py`, `dose_limits_per_kg.csv`, demo data) and the ICSE body section. Date-only values use the local date: `services/clock.py`, `APP_TIMEZONE` (default Asia/Karachi); never `date.today()` |
| Home visits | Module 6, on-demand visits for non-emergencies (`services/home_visits/`, `routers/home_visits.py`, page `/emergency`, doctor card and `/profile` settings; migration 0023: `home_visit_requests`, `home_visit_offers`, doctor base location, radius and switch). **Gate first:** the red-flag rules and an 11-question checklist (`home_visit_checklist.csv`) run before anything is saved or any doctor is shown; a hit returns only the 1122 notice. A reason that points to a clinic-only specialty (`home_visit_suitability.csv`) is sent to a clinic booking instead. **Matching:** auto (best-ranked doctor offered the request with 2 minutes to answer, then the next, up to 5, then "no doctor found") or choose one doctor (10 minutes). Ranking = proximity 0.4, specialty 0.25, availability 0.2, suitability 0.15 (`home_visit_weights.csv`, demo knowledge base); first accept wins (conditional UPDATE, partial unique indexes); a worker loop in `main.py` and any read settle timed-out offers. **Steps:** offered, accepted, en_route, arrived, completed, closed (doctor's summary) or cancelled, declined, no_doctor_found, expired, referred_emergency; one function enforces the order (`states.py`), every step has a timestamp, an audit row and in-app notifications. A doctor can refer to emergency care at any live step. **Location:** browser Geolocation only, no map, geocoding or routing service and no key; the patient taps "Use my current location" (accuracy shown) or types latitude and longitude; distance is a straight line (Haversine), shown to doctors rounded to 0.5 km, never as road distance or travel time; there is no computed ETA and no moving pin, only an estimate the doctor types, labelled "doctor's estimate". **Privacy:** the offered doctor sees the reason and the rounded distance; the matched doctor sees name, phone, written address and coordinates only while the visit is live; patients never see coordinates; an admin sees them through an audited view. Accepting a visit grants no record access (that stays the one-time code). The visit summary stays on the visit. No payment. Old `emergency_bookings` rows stay read-only ("recorded before the home-visit service"). A patient can ask for a female or a male doctor (every offer of that request respects it); the choice list shows gender, the doctor's home-visit fee, the PMDC badge and, for demo doctors, a "demo" label. A doctor who cancels before arriving sends the request back to matching (never offered to them again, within the same 5 offers); after arriving, the visit ends. Demo data: see the Demo dataset row. See `docs/claude-code-brief.md` section 2 |
| SRS gap closures | Migration 0025: `appointments.meeting_url` (a doctor's https link for an online visit; the patient gets it only 15 minutes before the start until the end), `admin_alerts` and `login_failures` (five failed sign-ins on one account in 15 minutes raise an alert on `/admin` until acknowledged). `family_history` is a fourth health-record kind that the medication check never reads. A text-size control (`components/ui/TextSizeControl.tsx`). `verify_password` answers "wrong password" for an account with no usable hash instead of failing. Requirement-by-requirement status: `docs/srs-compliance.md` |
| Demo dataset | `scripts/demo_dataset.py` (`services/demo_dataset/`): one seeded, idempotent script for a large synthetic dataset, all of it made up and marked: about 600 home-visit doctors (densest in Islamabad and Rawalpindi, then Lahore, Karachi, Peshawar, Faisalabad, Multan, Quetta, Sialkot, Hyderabad; specialties only from the home-visit suitability table; varied weekly hours, some off; male and female; languages; fees; ratings from real review rows), 500 patients (children to elderly, weights and heights, some pregnancy statuses, allergies, conditions), 2,000 appointments with payments and reviews, 1,000 text-only lab reports, vitals, medicines and reminders, and 294 home visits in every status except offered. Everything is marked demo: names start `[DEMO]`, emails end `@demo.noramedlink.test`, phones are `0300-000xxxx`, doctors' PMDC numbers are 7-digit numbers from 9900001 (no real doctor has one; signup refuses 9,900,000 and up, `services/pmdc.py` and `lib/pmdc.ts`), their verification is simulated (`doctor_profiles.is_demo`, `pmdc_source` "demo seed", an audit row for the simulated admin approval and PMDC step, a small "demo" label beside the badge, and the register lookup skips them). `.test` is a reserved domain, so only the sign-in form accepts this one demo domain. No mail is ever sent to a demo address (`email_client.is_demo_address`). Commands: `estimate` (seeds a scratch local database, reports rows and size, drops it), `seed`, `status`, `remove` with `--target local|neon` (`--reset`, `--yes`); `remove` deletes only demo users and what belongs to them. Three demo logins (patient, doctor, admin) get random passwords written to the git-ignored `.env` as `DEMO_<TARGET>_<ROLE>_PASSWORD`, never printed. The test suites run against localhost only and use a place no demo doctor covers (Gilgit), so a database that also holds the dataset gives them the same answers |
| Clinic directory | Real Islamabad clinics and doctors from Google Maps listings (unverified, not on Nora), in their own table `clinic_directory` (migration 0026, `services/clinic_directory/`, `scripts/import_clinic_directory.py`, CSV in git-ignored `data/`). Shown in the doctor choice as the middle of three sections ("Available on Nora MedLink", then "Not available yet (not connected with Nora MedLink)" with a disabled button on every listing, then "Demo doctors (test accounts)"), nearest first with a specialty filter (`GET /home-visits/clinics`, patients only, read-only). `SHOW_DEMO_DOCTORS` (on by default, because until real doctors register the demo doctors are the only ones who can accept a request; 0 hides them) controls whether demo doctors appear in home-visit lists and matching. **They never receive a request, are never matched and never show a PMDC badge**: no link to any account, no PMDC/verified/fee/request field, and `services/home_visits` must not import them (tests check all of this). Wording: "Real clinics & doctors near you (unverified, not on Nora, call them directly)", Google's rating is labelled as Google's. See `docs/clinic-directory.md` |
| MedGemma summary wording | **Off by default (`MEDGEMMA_ENABLED=0`).** `google/medgemma-1.5-4b-it` (Q4_K_M, llama.cpp, on our own server, `services/medgemma_client.py` refuses any non-local address) writes only the Key findings paragraph of the clinical summary (`services/icse/medgemma_wording.py`, background job `services/icse/ai_jobs.py`, status `queued/writing/ready/rejected/failed` in `key_findings.ai`, the doctor sees "Summary is being written"). Entities and flags stay rule-based. **Pictures (same model, same local server, needs the `mmproj` file, see `docs/medgemma.md`):** an X-ray, or a photo OCR read poorly, is read by MedGemma in a background worker (`services/image_reading.py`; routing at upload by `choose_route`; result in `structured_data_json.image_reading`; picture preprocessing in `services/image_prep.py`). X-ray text is labelled "AI observation – not a diagnosis", is withheld if it sounds like a diagnosis or prescription, and never reaches the clinical summary or medication check; a transcription is only offered to the patient to check and copy into the editor. Upload limit 25 MB (`MAX_UPLOAD_MB` default, Caddy 27 MB) The paragraph is used only if every check passes (no cut-off, notes, list, line-by-line copy, invented number, unlisted test/condition/medicine, changed severity or banned word); otherwise the rule sentence stays and the reason is stored. Identity is removed first; label "AI-generated (MedGemma), not clinically validated". `is_model_suggestion` (`services/entity_certainty.py`) is the only way to ask whether an entity is a model suggestion: never compare `method` with a model name. HF_TOKEN is read only by `scripts/medgemma/download_model.py`. See `docs/medgemma.md` |
| Doctor verification | The signup form asks for a PMDC registration number but no longer checks its form (any text is accepted; the number is still required, must not repeat another doctor's and must not be in the demo range; `services/pmdc.py`, mirrored in `lib/pmdc.ts`); an admin checks it on PMDC's free public register (`hospitals-inspections.pmdc.pk`, only the number is sent) or decides by hand; `doctor_profiles.pmdc_verified` drives a badge. A doctor can be active without it. Off with `PMDC_LOOKUP_ENABLED=0` and in test runs (`DISABLE_PAID_SERVICES=1`). Demo doctors (`is_demo`) are never looked up and show a "demo" label; numbers from 9,900,000 up are reserved for them and refused at signup |
| Account management | `/profile` has a "Sign-in and security" card (change password, change email) and a "Close your account" card (not shown to administrators). Routes `POST /account/change-password|change-email|deactivate|delete` (`routers/account.py`, `services/account_changes.py`, `services/account_closure.py`), all needing the current password (wrong one = 400, never 401, which would sign the browser out). Password change signs out every session and mails a notice. Email change: `users.pending_email` plus a 24-hour `change_email` link mailed to the new address (`POST /auth/confirm-email-change`, page `/confirm-email-change`); the old address keeps working until the link is used, then everything is signed out and the old address is told. **Deactivate:** `deactivated_at`, sessions revoked; signing in again with the right password within 30 days (`REACTIVATION_DAYS`) reactivates; accounts an admin blocked have no `deactivated_at` and stay blocked. **Delete = anonymize:** the user row becomes "Deleted user" with an unusable password (`deleted_at`), personal rows are deleted or scrubbed, id-only rows kept; every foreign key to `users.id` must be listed in `DELETE`, `SCRUB` or `KEEP` in `account_closure.py` (a unit test fails otherwise, so a new table cannot be forgotten). Blockers: upcoming appointments, live home visits. Migration 0027 (three nullable columns, additive) |
| Cycle tracking | Opt-in period tracker for **female patients only** (`gender == "female"`; everyone else gets 403, and the overview answers `available:false`). Migration 0028: `cycle_settings` (usual lengths, `share_with_doctors` default off), `cycle_periods`, `cycle_day_logs`; all three are in `DELETE` in `account_closure.py`. `services/cycle_rules.py` is pure (no clock, no database): weighted average of the last 6 cycles, cycles under 15 or over 90 days ignored, ovulation = next period - 14, fertile window -5 to +1, FIGO 2018 warnings worded as advice. `services/cycle_tracker.py` validates dates (local date, never in the future, no overlap, at most 15 days) and builds the pages. A doctor sees `GET /doctor/patients/{id}/cycle-summary` only with an active grant AND her sharing switch, and gets averages, last period, regularity and warnings, never daily logs, symptoms, moods or notes; each view is audited (`cycle.summary_view`). **No admin endpoint. Cycle data is never sent to an AI model or any outside service** (a unit test checks the imports). A "pregnant" status pauses predictions, warnings and reminders. **Redesign (migration 0033, `feat/cycle-redesign`):** the cycle pages have their own rose / lavender / peach / mint palette scoped to the `.cy` class in `app/globals.css` (Nunito loaded only by `app/dashboard/patient/cycle/layout.tsx`; plum dark mode stored in `localStorage` as `nora_cycle_theme`; the rest of the site stays indigo). Home has at most three cards (ring, week strip, late-period card only when it applies), tabs Home / Calendar / Insights / More, a bottom-sheet daily log, three-card onboarding, one-tap logging with Undo, discreet mode (`cycle_settings.discreet`: neutral "Wellness log" tile). A gap the patient calls missed or forgotten (`POST /patient/cycle/late-choice`, `cycle_periods.gap_flag`) is never counted as a cycle. `GET /patient/cycle/insights`. Prediction rules are unchanged by the visual work. The reminder loop (`cycle_reminders.py`, started in `main.py`) runs from 9:00 Asia/Karachi, deduplicated; the push and in-app text is always "You have a cycle tracking update." Web `/dashboard/patient/cycle`, mobile `features/cycle` (Health area) |
| Health tracker | Blood pressure, blood sugar and weight/BMI upgraded to work like the cycle tracker (`/dashboard/patient/vitals`, mobile `features/tracker`, Health area). Migration 0029: `vital_readings` (numbers, kind `bp`/`sugar`, sugar tagged fasting / after_meal / random) and `vitals_settings` (sharing switch **default on**, one reminder switch per tracker); no row means the defaults. The old free-text `vitals` rows (`/patient/vitals/basic`) are still written by the old form and are parsed into trends, averages and warnings (unreadable ones skipped). Weight and height stay in `patient_body_measurements`; the tracker only reads them. `services/vitals_rules.py` is pure: ACC/AHA 2017 blood pressure categories (180+ or 120+ is "seek medical care now"), ADA sugar ranges by context (under 70 low, under 54 urgent; the random-reading range is an app rule (demo)), BMI in gentle words from the WHO Asian cut-offs (18.5, 23, 27.5; never "obese" for the patient; the doctor keeps the medical terms), weight change of 5 % in 30 days. **A warning needs two readings in a row except the urgent ones.** Pregnancy: BMI paused and BP and sugar categories replaced by "Pregnancy ranges are different. Ask your doctor" (only the urgent lines stay). Doctor access: `GET /doctor/patients/{id}/vitals-summary` needs an active grant AND her switch (on by default), and the same switch now gates the latest BP and sugar in the doctor's patient list (`dashboard_access.py`); every doctor view is audited (`vitals.summary_view`), so are the switch (`vitals.sharing_on/off`) and delete-all (`vitals.delete_all`, which erases readings, old text readings and settings but not weight and height). The clinical summary (`services/icse/versions.py`) still reads the old vitals rows regardless of the switch. No admin endpoint; nothing goes to an AI model or outside service (a unit test checks the imports). Reminders: `vitals_reminders.py` at 9:00 Asia/Karachi, only for trackers she chose that have no reading yet today, push and in-app text always "You have a health tracking update." |
| Consultation support | Stages 1 and 2 of the doctor decision-support pipeline (`services/consult/`, `routers/consultations.py`, migration 0030: `consultations`, `consultation_events`). A doctor with an active grant gets the patient's history automatically (`GET /doctor/patients/{id}/consult/history`: diagnoses, active and stopped medicines, allergies, every lab result with date and printed range, earlier notes, treatment responses, each with source and date) and enters only new symptoms (text, duration, severity), observations and new vitals (`POST .../consultations`). The history comes from the same gatherers as the clinical summary and the medication check, so the blood pressure and sugar sharing switch applies; **missing or old items are listed under `gaps`, never assumed normal**. Symptoms the doctor types are stated findings; BioBERT only adds "model suggestion" entities; thin input returns `needs` (what to assess next). A doctor sees only their own consultations; every step is a row in `consultation_events`; creating and opening are audited. No diagnosis, ICD-10, candidate medicine, ranking or SHAP exists yet: those stages wait for the doctor's prescription model, an ICD-10 source and outcome data (see the plan in the conversation / brief). **Stage 3 (migration 0031, `consultation_diagnoses`, `services/consult/icd10.py`, `diagnosis.py`):** the words of each stated symptom, each condition the rules read and each model suggestion are matched to the official ICD-10-CM FY2027 table (`icd10cm.csv.gz`, CMS/CDC public domain, 74,879 codes with tabular inclusion terms and Alphabetic Index entries; rebuilt by `scripts/icd10_import/build.py`; the U.S. modification, not the WHO ICD-10; external causes V to Y never offered). **There is no diagnosis classifier** (this project trains no model: it uses and evaluates pretrained models and fixed rules only, and has no validated symptom-to-disease knowledge base): candidates are code matches for reported words with their evidence and a `words_found` figure that is *not* a probability; `classifier.installed` is false and says so. Thin input returns `needs` and no candidates. A candidate becomes a diagnosis only when the treating doctor confirms it (`POST .../diagnoses/{id}/confirm`, `reject`, or adds their own from `GET /doctor/icd10/search`); `PUT .../consultations/{id}` re-reads new symptoms, marks old candidates `superseded` (never deleted) and keeps decisions; every decision is a `consultation_events` row and an audit row. Cycle data is never read (a unit test checks the imports). **Stages 4 to 6, medicine options (migration 0032, `consultation_candidate_runs`, `services/consult/pathways|rules|safety|ranking|candidates|governance.py`, `consult_*.csv`, `docs/consult-decision-support.md`):** for a diagnosis the doctor confirmed, a rule-based, source-linked set of options for six adult pathways (primary hypertension, type 2 diabetes, uncomplicated lower UTI in non-pregnant women, acute sore throat, uninvestigated dyspepsia, H. pylori-positive dyspepsia); any other code returns "unsupported diagnosis", and "no medicine", "refer" and "outside the pathway" are normal results. The demonstration knowledge base quotes NICE NG136, NG28, NG109, NG84 and CG184 with recommendation numbers and dates (the guideline's own tier wording, no doses) and lists the same medicines on the WHO 24th list and the Pakistani notification of it (DRAP; a scan read by OCR); it is not clinically reviewed and not a formulary. Eligibility is tri-state (met, not met, unknown); unknown is never assumed. The safety filter reuses MSCIE and gives one of five statuses (Contraindication detected, Interaction warning, Review required, Insufficient patient information, No rule triggered); a medicine the tables do not know, a class, a missing allergy list or a missing or old eGFR can never read "No rule triggered". The ranking is a fixed weighted sum with every factor shown (`consult_ranking_weights.csv`), safety groups first; **LightGBM, LambdaRank and SHAP do not exist and must not be added (nothing is trained)**. There was no DARP module in the repository: governance is a thin layer (options only for a confirmed diagnosis, every option flagged for mandatory review, a written reason of at least 20 characters unless "No rule triggered", contraindicated options and options with missing information cannot be selected, every run and decision logged in `consultation_events` and the audit log) and **nothing in it creates a prescription** (a unit test checks the imports; the prescription form keeps its own re-check and override reason). `scripts/verify_consult_sources.py` re-checks every quote against the source texts. **Web screen:** the patient page has a "Consultation" tab (`/dashboard/doctor/patients/[id]/consultation`) (`components/dashboard/doctor/consult/`, `hooks/doctor/use-consultation.ts`, `tests/e2e/consultation.spec.ts`): history with gaps, symptoms and vitals, diagnosis candidates the doctor confirms (or an ICD-10-CM search; a doctor's own pick is confirmed at once), then the medicine options with sources, safety status, ranking factors, DRAP line and the select/reject decision; web only, not in the mobile app. **DRAP registration numbers:** `consult_drap_registrations.csv` (`services/consult/drap_registry.py`) ships with no numbers ("DRAP registration not verified"); a person fills rows in by hand from DRAP's Registered Drugs Index, which is never scraped (no published download, API or licence) and is shown with DRAP's own disclaimer Migrations 0030, 0031 and 0032 are local only until the Neon backup |
| Diagnoses and tests (doctor to patient) | Part C. Migration 0036: `diagnoses` (status draft / published / resolved), `diagnosis_versions` (one row per save, only added: title, optional ICD-10-CM code, severity, the doctor's plain-language summary, rich-text notes as a validated JSON document, symptoms, advice, follow-up date, linked prescription ids, change note) and `test_orders` (name from a demo test list or typed, reason, urgency routine / soon / urgent, preparation, due date, status suggested / done / cancelled, linked report). Code: `services/diagnoses/` (`service.py` rules, `richtext.py` allow-list, `catalogue.py` + `test_catalogue.csv`), `routers/diagnoses.py`. **Not the consultation candidates**: nothing here is suggested by a rule or a model, no AI writes any of it (the summary is required and written by the doctor), and a doctor's own ICD-10 pick only uses the existing `GET /doctor/icd10/search`. **Access:** write, edit, publish, resolve and cancel are only for the authoring doctor holding an active grant (another doctor with a grant reads published and resolved items but gets 403 on changes; drafts are visible only to their author, and to nobody else, 404). The patient sees only their own published or resolved diagnoses, never a draft (`/patient/diagnoses`, `/patient/tests`, `/patient/care-summary` for the Home tile). Medicines on a diagnosis are only the doctor's own confirmed prescriptions for that patient (so each passed the MSCIE check); the patient adds them to reminders only by confirming in `AddToReminders.tsx`, which uses the normal medication and reminder endpoints. Notes: the browser editor (TipTap, `components/care/RichEditor.tsx`) sends JSON, never HTML; the server keeps only paragraphs, headings (levels 2 and 3), bullet and numbered lists, bold and italic (`richtext.py`), and the patient page draws them with its own renderer (`RichNotes.tsx`). A test result is uploaded through the normal report upload and then linked (`POST /patient/tests/{id}/result`, must be the patient's own report); the doctor is notified. Notifications never carry a diagnosis or test name. Audit: `diagnosis.create/publish/edit/resolve/view`, `test.suggest/cancel/result_view` and `record.view` for the lists, all shown under "Who saw my record". Web only: doctor tabs Diagnoses and Tests on the patient page, patient pages `/dashboard/patient/diagnoses` and `/tests`, a Home tile and sidebar links; "Book follow-up" opens `/doctors?book=<doctor user id>`. Not built: file attachments on a diagnosis |
| Visit streaks and scores | Gamified streak and score for appointments, patient and doctor, web and mobile. Migration 0037: `points_events` (one row per award, partial unique indexes make every award once per appointment or once per day), `user_badges`, score/streak columns on both profiles, `appointments.checked_in_at/started_at/completed_at`. **Points are added only by the server** (`services/gamification/`: `rules.py` pure, `service.py`, `routers/gamification.py`); the browser and phone only call check-in, start-visit and complete-visit. Patient: book +20 (max 2 a day), check-in +50 (+100 for a slot before 10:00 clinic time; window 30 minutes before to 15 after), milestones 3/5/10 +100, every check-in +25 (every 4th gives a streak freeze instead, max 2; start with 1); a no-show or an unattended visit 24 h past its end ends the streak unless a freeze is used. Doctor: on-time start +30 (a late start earns 0), complete +40, full day +150 with a clinic streak. **Points are never subtracted. No random prizes. Nothing rewards medical content** (a test checks the scoring code). The patient leaderboard does not exist; the doctor one is opt-in (`show_on_leaderboard`, default off) and shows "Dr. FirstName", streak and weekly points only. Web: `/dashboard/patient/appointments`, `/dashboard/doctor/clinic` (`components/streaks/`, `styles/streaks.css` scoped to `.sk`, the site's rose palette and fonts; sound uses the fun-prefs switch, off by default). Mobile: `features/streaks` panels at the top of My appointments and Today, no sound or haptics. `prefers-reduced-motion` / reduce-motion removes confetti and count-up. Everyone started at zero (no backfill) |
| Profile pictures | Everyone can add a picture in `/profile` (`components/profile/AvatarCard.tsx`, `components/ui/avatar.tsx` shows it or the initials). Migration 0034 (`users.avatar_path`, `avatar_updated_at`). `services/avatars.py` re-encodes every upload to a 256 px square JPEG (JPG, PNG, WebP, HEIC; 2 MB; EXIF dropped) under `<uploads>/<user id>/avatar/`; `routers/avatars.py`: `POST/DELETE /account/avatar`, `GET /avatars/{user_id}` (private, never via `/files`). Who may look: the owner, an admin, a patient at an approved doctor, a doctor at a patient with an active grant; anyone else gets one 404. Audited (`account.avatar_change/remove`); removed with the account |
| Weekly hours and clinic location | `/profile`. **One appointment length per doctor** (`doctor_profiles.appointment_minutes`, 10/15/20/30/45/60, default 10) and an optional **gap between patients** (`gap_minutes` 0/5/10, idle time, default 0); slot generation (`services/scheduling.py`) reads these, and `doctor_availability.slot_minutes` is only a legacy mirror. Booked appointments keep their own duration and are never changed. The editor (`components/profile/AvailabilityEditor.tsx`, `hours/DayRow.tsx`, `lib/hours.ts`) shows one On/Off row and one From-To range per day (second range allowed, max 2, 15-minute steps), merges back-to-back windows on load, has presets and "Copy Monday to all weekdays". **Migration 0035** also sets every existing doctor to 10 minutes: run it on production only with the team's approval. **Clinic location** (`components/profile/ClinicLocationCard.tsx`, `routers/clinic_location.py`, `services/geocoding.py`): the doctor searches an address (Pakistan only) through one swappable provider (OpenStreetMap Nominatim by default, no key, `GEOCODER_*` settings, one request a second, cached, off in test runs); the name, address, city and pin are saved to `hospital_name`, `clinic_address`, `city`, `base_latitude/base_longitude` (the home-visit base). Latitude and longitude sit under "Advanced". Typed addresses and the map area are sent to OpenStreetMap: this is the doctor's side only, and the patient `/emergency` page still uses browser location only. Nominatim's usage policy discourages as-you-type search, so use a paid or self-hosted provider before real traffic |
| Help chat | Floating "Help chat" for patients only (`components/help/HelpChat.tsx`, `POST /patient/help-chat`, `services/help_chat.py`). General guidance: it is given only what the patient types and **never reads a record**. Order: warning signs -> 1122 notice; "how much / can I take / is it safe" and "do I have" -> fixed refusal; app questions -> fixed answer with a link; other general questions -> AI (`AI_API_KEY`) only if the reply passes the guards (no diagnosis, dose, "safe", clinician claim), else a fixed answer. Identifiers removed first; nothing stored or logged; rate limited with `AI_LIMIT`; every reply carries the advisory note |
| Signed-in frame and fonts | Pages outside the dashboards use `components/layout/AppFrame.tsx` (left sidebar, slim top strip) when signed in; public pages keep the top bar (`SitePage`). `FontPicker` + `lib/display-prefs.ts` set `data-font` on `<html>` (Poppins headings + Nunito text by default; rounded, serif, easy-to-read, device) before first paint |
| Fun layer (medicines, vitals) | Web only. `styles/fun.css` + `hooks/use-tap-fx.ts` (one delegated pointer listener mounted by `components/fun/TapFx.tsx`): neon glow, squish and a ripple from the tap point on `.gradient-button`, `.secondary-button` and `[data-fx]`; one neon colour per feature via `data-neon` (medicines cyan, vitals pink, appointments violet, success lime). **Calm areas never get effects**: anything inside `[data-calm]`, `role="alert"` or a `dialog` is skipped (doctor and admin pages, report detail). Sound and vibration are OFF by default (`lib/fun-prefs.ts`, switches in `/profile`, kept in `localStorage`). `prefers-reduced-motion` removes bounces, ripples, confetti, pulses and the mascot animation. Today's medicines (`components/patient/medicines/`): Morning/Afternoon/Evening/Night cards, Taken (pop + confetti, then the card slides to Done), Skip, and a Snooze that is a local nudge on the page only (nothing is saved or sent); late doses are soft amber. Marking still uses the unchanged `markReminder`. `GET /patient/medicine-reminders/streak` is read-only (`services/medicine_streak.py`: a day counts when every scheduled dose was taken; days with no dose are neutral; an unfinished today never breaks it). Vitals: three tiles (`VitalTiles.tsx`) that are also the tabs; heart rate, temperature and SpO2 have no storage and are not shown |
| Web security | `next.config.ts` sends `nosniff`, `X-Frame-Options: DENY`, a referrer and permissions policy, a non-breaking CSP (`frame-ancestors 'none'`, `base-uri`, `form-action`, `object-src`) and HSTS in production; `X-Powered-By` is off. The backend loads its OCR and language models once at startup; `/health` reports `models: loading|ready` and the browser tests wait for `ready` |
| Config | **One `.env` in the repo root** for Next.js and FastAPI (template: root `.env.example`); real environment variables win (Render). `.env` points to the local database. The Neon direct connection string is `NEON_DATABASE_URL` in the same `.env`, read only by a command given `--target neon`; the test suites never run against it |
| Hosting | Render monorepo, `render.yaml`: nora-web (Next.js), nora-api (FastAPI, `backend/`), nora-db (PostgreSQL), free plan |
| OCR | **Local OCR** by default (`services/local_ocr.py`): PDF text layers are read directly; scans and photos go through RapidOCR 3 (ONNX, CPU) with the PP-OCRv5 detector and English recogniser, downloaded once to `backend/models/` (checksum-verified); boxes are rebuilt into table rows (`services/ocr_layout.py`), and numbers read with a score under 0.90 are listed as "check against the original report", never changed. No key, nothing leaves the server. There is no Tesseract |
| AI | One `AI_API_KEY` (Gemini, OpenAI or Claude, picked from the key prefix by `services/ai_client.py`), rule-based fallback otherwise; BioBERT NER. Patient identifiers are removed before any prompt leaves the server (`services/privacy.py`), and an AI summary with a number that is not in the report is rejected (`services/ai_guard.py`). Every patient-facing summary and alert is in everyday words: medical terms get everyday wording with the term once in brackets (`services/plain_language.py`, dictionary `services/knowledge/data/plain_terms.csv`, a demo knowledge base); without an AI key the summary is built by fixed rules (`services/patient_summary.py`) |

There is **no** Flutter app, **no** Node gateway and **no** Prisma. Do not create them.
The SRS/SDS documents describe some of these; the code is the source of truth.

---

## 3. Repository map

```
app/                      Next.js pages (App Router)
  api/backend/[...path]/  Same-origin proxy: the browser reaches FastAPI only through this
  api/auth/*              login, signup, logout: set or clear the HttpOnly session cookies (signup logs in at once; the email is confirmed afterwards by a link, and nothing is blocked until then)
  api/drug-check/         Old OpenFDA lookup, used by no page; superseded by services/mscie/openfda.py (ask before deleting)
  dashboard/patient/      Patient dashboard (renders components/patient/PatientWorkspace.tsx)
  dashboard/doctor/       Doctor dashboard, one page per thing: layout.tsx (DoctorFrame: sign-in check, shared data, DoctorShell), Home tiles,
                          /appointments, /patients, /patients/[id]/[[...tab]] (Overview, Vitals, Medicines, Reports, Consultation, Diagnoses, Tests), /reports,
                          /home-visits; pages in components/dashboard/doctor/pages/, navigation in lib/doctor-nav.ts. Messages, My feed
                          and Notes are not listed because they do not exist yet; old `#anchor` links redirect from Home
  admin/                  Admin dashboard
  icon.svg, favicon.ico, apple-icon.png, manifest.ts   App icons (generated, see section 15)
components/
  ui/                     Shared building blocks: Button, Card, fields, Badge, Alert, Skeleton, ...
  layout/                 SitePage, SiteHeader, PageHeader, DashboardShell
  landing/ auth/ patient/ dashboard/ admin/ doctors/ ...   Feature components
hooks/                    Generic hooks (use-*.ts); feature data hooks in hooks/<area>/
lib/api.ts                The only API client; every call goes to /api/backend/...
lib/auth.ts               Session helpers (getSession, clearSession, dashboardPathForRole)
lib/types.ts              Shared TypeScript types matching FastAPI responses
scripts/                  dev.ps1 (`npm run dev:all`: backend + frontend + Stripe listener), icon generator, screenshot capture, phone-overflow finder; ocr_bench/ and mscie_bench/ (evaluation data);
                          ddinter_import/build.py (rebuilds the DDInter tables)
notebooks/                Evaluation notebooks (ICSE, plain language, MSCIE), committed with outputs
render.yaml               Render blueprint (deploy); .env.example: every environment variable, documented
backend/
  main.py                 FastAPI app; runs `alembic upgrade head` at startup
  config.py               Every environment variable, read once into `settings`
  logging_config.py       Handler for the backend's "nora.*" loggers
  rate_limit.py           Rate limits (slowapi) and the 429 response
  pagination.py           ?limit=&offset= parameters and the Page[T] response
  models.py               SQLAlchemy models: the single source of truth for the schema
  schemas.py              Pydantic request/response models
  dependencies.py         get_current_user, require_patient / require_doctor / require_admin
  routers/                One router per feature area; thin (parse, check access, call a service)
  services/               Business logic (mscie/ medicine safety, report_service, scheduling, home_visits/, OCR, AI, ...)
    icse/                 Module 3: entities, flags, versioned clinical summaries, AI wording of key findings
    mscie/                Module 4: medication-safety engine, alternatives, patient context, prescribing
    home_visits/          Module 6: state machine, emergency gate, matching, offers, workflow, views, worker
    demo_dataset/         The synthetic demo dataset: pure seeded generators (places, doctors, patients, appointments, home visits, reports) and the writer
    knowledge/            CSV knowledge bases and their loader (tables.py)
  migrations/versions/    Alembic migrations (0001 baseline ... 0025 meeting link and admin alerts; see `alembic current`)
  pyproject.toml          ruff lint and format settings
tests/acceptance_test.py  End-to-end auth, ownership and safety checks over HTTP
docs/claude-code-brief.md Phase plan, approved decisions, current state, known problems
mobile/                   The Expo (React Native) app: own package.json, excluded from the website's tsc and eslint. Plan: docs/mobile-plan.md
```

Old URLs `/dashboard` and `/doctor-dashboard` redirect (307) in `next.config.ts`. Do not recreate them.

---

## 4. Commands (Windows, PowerShell)

The app needs **two terminals running at the same time**: backend and frontend.

| Task | Command (run from the repo root unless stated) |
|---|---|
| Install frontend | `npm install` |
| Install backend | `cd backend; python -m venv venv; .\venv\Scripts\activate; pip install -r requirements-dev.txt` (app + dev tools) |
| Run backend | `cd backend; .\venv\Scripts\activate; uvicorn main:app --port 8000` |
| Run frontend | `npm run dev`, then open **http://localhost:3000** (not the 192.168.x.x address) |
| Lint | `npm run lint` |
| Type-check | `npx tsc --noEmit -p .` |
| Backend lint + format | `cd backend; .\venv\Scripts\python.exe -m ruff check .; .\venv\Scripts\python.exe -m ruff format .` |
| Production build | `npm run build` (can run while `npm run dev` is running; Next 16 keeps dev output in `.next/dev`) |
| Backend unit tests | `cd backend; .\venv\Scripts\python.exe -m pytest` (no database, no network; `backend/tests/`) |
| Acceptance tests | Start the backend with `$env:DISABLE_PAID_SERVICES="1"`, then `$env:DISABLE_PAID_SERVICES="1"; backend\venv\Scripts\python.exe tests\acceptance_test.py` (both servers running; no AI, OCR.space, openFDA or Stripe call is made; with the same `STRIPE_WEBHOOK_SECRET` in both it signs test webhook events itself) |
| Browser (e2e) tests | Same backend as above, then `$env:DISABLE_PAID_SERVICES="1"; npm run test:e2e` (report in `test-results/e2e-report`) |
| Screenshots for review | `npm run screenshots` (dev server running; uses the installed Microsoft Edge) |
| Phone overflow check | `node scripts/find-overflow.mjs http://localhost:3000/<page>` (lists elements wider than 390px) |
| Backend smoke tests | `$env:HF_HUB_OFFLINE="1"; backend\venv\Scripts\python.exe backend\test_quick.py` |
| Demo dataset | `backend\venv\Scripts\python.exe scripts\demo_dataset.py estimate` (size it on a scratch local database), then `seed --target local`, `status --target local`, `remove --target local`; the same with `--target neon` (reads `NEON_DATABASE_URL` from `.env`; add `--yes` for `remove` and `seed --reset`). The backend must have started once on the target so the tables exist |
| Migration state | `cd backend; .\venv\Scripts\python.exe -m alembic current` |
| Query counts (N+1) | `$env:DISABLE_PAID_SERVICES="1"; backendenv\Scripts\python.exe tests\query_count_test.py` (local database only; fails if any list endpoint runs more SQL with 15 rows than with 3) |
| Schema drift check | `cd backend; .\venv\Scripts\python.exe -m alembic check` (must report no new operations) |
| Free a stuck port | `Get-NetTCPConnection -LocalPort 8000 -State Listen \| ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }` |

---

## 5. Architecture rules

- **FastAPI is the single backend.** All new business logic goes into a FastAPI router + service.
  Do not add Next.js API routes with business logic or database access.
- **The frontend calls the backend only through `lib/api.ts`**, which goes through the
  `/api/backend` proxy. Never call `localhost:8000` from the browser.
- **Identity comes only from the verified token** (the session cookie, added by the Next.js proxy). Never read a user ID from the query string or
  request body. Use the `require_*` dependencies for role checks.
- **Ownership checks are mandatory:** a patient touches only their own data; a doctor sees a
  patient's data only while an active `PatientDashboardAccess` grant exists; admin routes use
  `require_admin`.
- **Exactly three roles:** `patient`, `doctor`, `admin`. There is no pharmacist role. Do not add one.
- **Only admin-verified, active doctors** are visible or bookable by patients.
- **Uploaded files are private.** Serve them only through `routers/files.py` (owner or active grant,
  short-lived signed links). Never mount `uploads/` publicly.
- **One report table:** `patient_reports`. `medical_documents` is a read-only legacy table; the ORM
  blocks writes to it. Do not drop it without explicit team approval.
- Keep `lib/types.ts` in sync with FastAPI response shapes.

---

## 6. Medical safety rules (non-negotiable)

These come from the project scope (limitations LI-1 and LI-5). They override convenience.

1. **Advisory only.** No output may diagnose, prescribe, or state a medicine is definitely safe.
   Use wording such as "potential interaction" and "for physician review".
2. **Deterministic rules decide risk; the LLM only explains.** An LLM must never raise or lower a
   safety status. If the knowledge base has no data, say "no data", never "safe".
3. **Red-flag symptoms → hard emergency redirect.** Show "Call 1122 or go to the nearest emergency
   department." Do **not** offer booking or a home visit for that request.
4. **Every AI output shown to a user carries an "AI-generated, advisory, verify with a clinician" note.**
5. **Physician overrides of safety alerts require a written justification** and are logged.
6. **The emergency page is not an emergency service.** It must never show an assigned doctor or
   ETA unless a real one exists, and it always shows the 1122 notice. The `/emergency` page is the home-visit
   page: a doctor appears only after a real accept, the only time shown is one the doctor typed (labelled
   "doctor's estimate"), and a request is never saved or offered when the gate finds an emergency.

---

## 7. Data honesty rule

**Never show invented data as if it were real.** No sample patients, sample doctors, fake vitals,
fake ratings, fake timestamps ("just now"), fake counts or placeholder statuses ("Stable").
When there is no data, show an honest empty state ("Not recorded", "No reports uploaded yet").
Test data belongs in tests, never in UI fallbacks.

---

## 8. Security and privacy rules

- **Never read aloud, print, log or copy secret values** from `.env` (the project's one env file).
  When checking configuration, report only whether a value is set (true/false).
- Mask database URLs in any output you show (`postgresql://user:****@host`).
- Only edit `*.env.example` files, and only with placeholder values. Never commit real secrets.
- Never commit runtime files: `*.log`, `uploads/`, `.next/`, virtualenvs.
- Never log one-time codes, passwords, tokens or medical text.
- Use realistic **fake** data in examples and tests (e.g. `patient1@test.com`, CNIC `12345-1234567-1`).
- Rate limits on one-time codes (5 failures / 15 min) must stay in place.

---

## 9. Database and migrations

- **Every schema change is an Alembic migration** in `backend/migrations/versions/`, matching a
  change in `models.py`. Never use `create_all` for schema changes.
- **Migrations are additive and idempotent:** check before creating tables, columns or indexes.
  Never drop or rename tables or columns, and never delete data, without explicit approval.
- Data-moving migrations need a proposal (column-by-column mapping) and approval **before** they are written.
- A downgrade that would delete data must refuse to run.
- Verify new migrations on a scratch database (`noramedlink_alembic_check`, localhost only, dropped
  afterwards) and confirm `alembic check` reports no drift.
- Database timestamps are timezone-aware UTC.

---

## 10. Testing

- `tests/acceptance_test.py` must stay green. Extend it whenever you add or change an endpoint:
  401 without a token, 403 for the wrong role or inactive account, and ownership isolation.
- Tests that write to the database must:
  - refuse to run unless every database URL points to localhost (check the hostname only);
  - create users only with the `phase0-test-` email prefix;
  - delete only those users and their rows (and upload folders) in a `finally` block.
- **Never call paid or external services in tests** (Gemini, OpenAI, Claude, openFDA, Stripe). Tests that would
  must skip when a key is configured. `DISABLE_PAID_SERVICES=1` (backend and test process) makes the
  backend ignore every AI and Stripe key, so the whole suite runs with no paid or external call.
- Safety logic (red-flag rules, interaction rules, state transitions) needs unit tests with
  explicit cases, including the cases listed in the brief. Unit tests live in `backend/tests/`
  (pytest): no database, no network, and `conftest.py` blanks every AI and OCR key.
- Browser tests live in `tests/e2e/` (Playwright, installed Edge, desktop and 390px projects).
  `tests/e2e/fixtures.py` creates and removes their `phase0-test-` users with the acceptance
  suite's guard and cleanup. Select elements by role and label, as a user would. Pages and flows
  that change get a test; tests that would reach an LLM skip when a key is set.
  Never run the e2e and acceptance suites at the same time (each cleans up the other's users).

---

## 11. Workflow and git

- **Plan first.** For each phase or batch: read the relevant code, propose files and approach,
  then **stop and wait for approval** before editing.
- **One branch per phase** (`phase-2-patient-modules`, ...). Never commit to `main` directly.
- **Small, focused commits**, one feature area each, using Conventional Commits:
  `feat(scope): ...`, `fix(scope): ...`, `chore: ...`, `docs: ...`, `test: ...`.
- **Do not push** unless the team explicitly asks. Merges to `main` happen through pull requests.
- If you discover a problem outside the current task, **flag it; don't silently fix it.**
  If you judge a fix necessary for safety, make it in its own commit and say so clearly.
- At the end of each phase, update section 2 ("Current state") of `docs/claude-code-brief.md`.

---

## 12. Windows gotchas

- Windows PowerShell 5.1 splits arguments at embedded double quotes. For multi-line commit
  messages, write the message to a file and use `git commit -F <file>`.
- `LF will be replaced by CRLF` warnings from git are expected; ignore them.
- Stopping `npm run dev` can leave orphaned `node` processes holding port 3000. Free the port
  before restarting (see the command table).
- PowerShell pipes may add a UTF-8 BOM to JSON output; write JSON to a file and read it from there.
- Python virtualenv: `backend\venv\Scripts\python.exe`. Activate with `.\venv\Scripts\activate`.

---

## 13. Definition of done

A change is done only when all of these hold:

- [ ] `npm run lint`: 0 errors (existing warnings may remain; add no new ones)
- [ ] `npm run build`: passes
- [ ] `ruff check`, `ruff format --check` and `pytest` in `backend/`: pass (when Python changed)
- [ ] `tests/acceptance_test.py`: all passing, with new checks for new behaviour
- [ ] UI changes: no horizontal scroll at 390px wide; loading, empty and error states all handled
- [ ] `alembic check`: no drift (when models changed)
- [ ] No invented data, no secrets in output, safety rules respected
- [ ] A short manual click-through is written for the human to run (agents cannot drive the browser)
- [ ] Commits are small and clearly described; nothing is pushed

---

## 14. Ask before you

- add a pharmacist role, another payment gateway or live (non-test) Stripe keys, or push notifications beyond the phone app's (approved in phase 9 of `docs/mobile-plan.md`: Expo push service, off unless `PUSH_ENABLED=1`, generic lock-screen text);
- delete a page, a table, a column or any data;
- change an approved decision recorded in `docs/claude-code-brief.md`;
- use an external API not already in the project (and never the discontinued RxNav interaction API).
---

## 15. UI and frontend conventions

The look is a **midnight glassmorphism theme** (approved Dec 2026, branch `feat/glass-theme`): deep blue-grey background #111B30, midnight navy
#101D38 structure, slate blue #263B60 frosted surfaces, muted ice blue #83BCEB accent (buttons use dark text on it), dusty lavender
#A9A5D6, muted teal #55C6B0 for success, soft white #F2F5FA text. Change it through the tokens in `tailwind.config.js` and
`app/globals.css` (the end of that file remaps the old light utilities such as `bg-white` and `text-slate-700`), not per component.
Severity is never colour alone: keep the words and icons.

**Type and tokens**
- One font: **Inter**, loaded with `next/font` in `app/layout.tsx` (`--font-sans`, Tailwind
  `font-sans`). Do not add other fonts.
- Use the Tailwind tokens in `tailwind.config.js`, never new hex values: `brand.blue` #2563EB,
  `brand.teal` #00BFA6, `brand.navy`, `ink` / `ink-muted` for text, `surface` / `surface-soft` /
  `surface-page` for backgrounds, `line` for borders. Radius `rounded-card` (16px) and
  `rounded-control` (12px); shadows `shadow-card`, `shadow-card-hover`, `shadow-focus`.
- The primary action is the blue→blue gradient (`Button variant="primary"`). One primary
  action per area; everything else is `secondary` or `ghost`. `danger` is for destructive actions.

**Shared components (use these before writing new markup)**
- `components/ui`: `Button` / `ButtonLink` (variants `primary | secondary | ghost | danger`,
  sizes `sm | md | lg`, `loading`, `icon`), `Card` / `CardHeader`, `TextField` / `TextAreaField` /
  `SelectField` (label, hint, error built in), `Badge`, `Alert`, `EmptyState`, `Skeleton` /
  `SkeletonCard`, `Spinner` / `PageLoader` / `ErrorState`, `StatCard` / `StatCardSkeleton`,
  `ConfirmDialog`, `NoraLogo`. `cn()` from `lib/cn.ts` joins class names.
- `components/layout`: `SitePage` + `SiteHeader` for public pages, `PageContainer` / `PageHeader`
  for page titles, `DashboardShell` for the doctor and admin dashboards. The patient dashboard
  uses its own layout in `components/patient/workspace/layout.tsx`.
- Keep files small: a component over ~250 lines gets split into sections (see
  `components/patient/workspace/` and `components/admin/AdminSections.tsx`).

**Every async state is visible**
- Buttons that start a request use `loading` and a verb label ("Saving...", "Approving..."), and
  related buttons are disabled until it finishes.
- Page and section data loads show a **skeleton shaped like the content**, not a bare spinner.
  `PageLoader` is only for the full-page session check.
- Errors show `ErrorState` or `Alert` with a retry. Empty data shows an honest `EmptyState` (section 7).
- Destructive actions (reject, delete) go through `ConfirmDialog`.
- A 429 from the API is an `ApiError` with `retryAfterSeconds`; show its message, do not retry in a loop.

**Hooks**
- Pages render; hooks fetch. Feature data lives in `hooks/<area>/use-*.ts` (for example
  `use-report-list`, `use-doctor-dashboard`, `use-admin-dashboard`) and calls only `lib/api.ts`.
- Protected pages start with `useAuthGuard(role)`: it confirms the session with `/auth/me`,
  signs out on 401/403 and sends the wrong role to its own dashboard.
- Generic hooks in `hooks/`: `useDebouncedValue` (search inputs, 200–300 ms),
  `useThrottledCallback` (scroll and resize handlers, ~100 ms), `usePagination`, `useScrollSpy`,
  `useMediaQuery` / `usePrefersReducedMotion`, `useAsyncAction`, `useToast`, `useStoredSession`,
  `useNotificationPermission`.
- Requests that can be superseded (search, filters) abort the previous one (see `use-report-list`).

**Lists and pagination**
- Paginated endpoints take `?limit=` (1–100, default 20) and `&offset=`, and return
  `{ items, total, limit, offset }` (`Page<T>` in `lib/types.ts`). Show "Load more" or pages from
  `total`; never assume one request returns everything.
- Search and filters run on the server (for example `GET /patient/reports?q=&department=&validation_status=`).
  Department slugs come from `lib/departments.ts`, which mirrors the backend list.

**Motion**
- There is no 3D or WebGL: three.js was removed with the landing redesign. The hero shows a still report-and-trend
  preview (`components/landing/HeroPreview.tsx`). Do not add 3D back.
- `Reveal` keeps content visible without JavaScript; only elements below the fold animate in.
- Hover and press transitions are 200 ms; the scroll reveal is 500 ms. `prefers-reduced-motion`
  turns all of it off (`app/globals.css`). Motion never hides information.

**Layout, accessibility, icons**
- Design for 390px first. Flex and grid children that hold text get `min-w-0`; long emails and
  names use `break-words` / `truncate`. Check with `scripts/find-overflow.mjs`.
- Inputs always have a visible label (the field components do this). Keep the focus-visible ring.
  Loaders use `role="status"` with an `aria-label`.
- Icons are `lucide-react`. The app icons (`app/favicon.ico`, `app/icon.svg`, `app/apple-icon.png`,
  `public/icons/*`, used by `app/manifest.ts`) are generated by `scripts/generate-icons.py` from
  the `NoraLogo` mark; regenerate them, never hand-edit.
- AI output on screen carries the disclaimer from `buildMedicalDisclaimer()` in
  `lib/patient-dashboard.ts` (section 6.4).

---

## 16. Backend conventions

- **Settings:** read configuration only from `config.settings` (`backend/config.py`). A new
  environment variable gets a field and default in `Settings`, a line in `load_settings()`, and a
  placeholder in the root `.env.example`. Never call `os.getenv` in app code.
- **Routers stay thin:** parse the request, check identity and ownership, call a service, build
  the response. Rules, AI calls and data shaping go in `services/` (for example
  `services/mscie/`, `services/scheduling.py`, `services/report_service.py`).
  Aim for files under ~400 lines.
- **Rate limits:** endpoints that cost money or protect accounts (login, signup, uploads, OCR, AI,
  access codes) use `@limiter.limit(...)` from `rate_limit.py` and take `request: Request`.
  Everything else gets the default limit. Limits are defaults in `backend/config.py`.
- **Pagination:** list endpoints that can grow use `page_params` and `paginate()` from
  `pagination.py` and return `Page[T]`. Validate filter values and return 422 for unknown ones.
- **Response models:** use plain `str` for emails in output models; `EmailStr` belongs on inputs only.
- **Logging:** `logging.getLogger("nora.<area>")`. Never log one-time codes, passwords, tokens,
  phone numbers or medical text (section 8).
- **Style:** ruff with the settings in `backend/pyproject.toml` (line length 120, import sorting).
  Format-only changes go in their own commit.
