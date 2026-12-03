# Nora MedLink: modules and features

The project scope, kept here for reference, with the status of every feature in the code.
Statuses: **Done** (built and tested), **Partial** (built, with a stated gap), **Not built**.
Update the status column in the same commit that changes a feature.

Not a medical device: every medical feature is advisory (AGENTS.md section 6).

## Module 1: User and Profile Management

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Secure registration and login for patients, doctors and administrators with encrypted credentials and role-based access control | Done | `routers/auth.py`, `services/sessions.py`, `dependencies.py`; HttpOnly cookie sessions |
| FE-2 | Manage personal profile (age, gender, contact details, medical role) | Done | `routers/profile.py`, `services/profiles.py`, `/profile` page: name and phone for everyone; date of birth (age is computed), gender, blood group, city, address and emergency contact for patients; CNIC shown masked |
| FE-3 | Doctor profiles: specialization, qualifications, availability, consultation fees, verification status | Done | Qualifications, experience, languages, city, consultation types, fee, bio and verification (specialization and PMDC number are locked to the admin) on `/profile`; weekly availability in `components/profile/AvailabilityEditor.tsx` (`GET/PUT /doctor/availability`) |
| FE-3b | Doctor verification: PMDC registration number | Done | Signup checks the number's form and stores it as `12345-P` (`services/pmdc.py`, mirrored in `lib/pmdc.ts`). The admin checks it on the PMDC public register ("Check on PMDC") or decides by hand with a written reason; `doctor_profiles.pmdc_verified` is true only for found + ACTIVE + matching name, or the admin's decision. A doctor can be approved and active without it; a verified doctor shows a "PMDC verified" badge and can be filtered. Details below |
| FE-4 | Confirmations and reminders to patients and doctors | Done (in-app and email) | `services/notifications.py`, `GET /notifications` (+ unread-count, read, read-all, dismiss), `/notifications` page, bell with a dropdown and live toasts: events for patients, doctors and admins (bookings, moves, cancels, visits, payments, refunds, prescriptions, record access, doctor reviews) with links, plus 24-hour, 1-hour and 5-minute reminders. Email via Resend (`docs/email.md`). Phone-app push: `services/push.py`, `POST /notifications/devices` (+ `/remove`), off unless `PUSH_ENABLED=1` |

### Email (Resend): confirmation, password reset, appointment emails and reminders

Full detail, limits and setup in `docs/email.md`. In short:

- **Sign-up** creates an unconfirmed account and emails a link (24 hours, once). Nothing is blocked; a banner on the
  dashboards and profile offers a new link (one a minute, 3 an hour). Accounts that existed before keep their flag.
- **Forgot password** (`/forgot-password`): a 6-digit code by email (10 minutes, 5 tries, once). The answer is the same
  for every address. A reset signs the account out everywhere, confirms the address and sends a "password changed" notice.
- **Appointments**: a booking, move or cancellation emails the patient and the doctor (Pakistan time, type, the other
  person's name, never the reason). A reminder goes 5 minutes before the visit unless the person switched it off
  in `/profile`; it is withdrawn if the appointment moves or is cancelled and dropped if it could not go in time.
- **Not a cron job**: the reminder row is written at booking and a loop inside the server sends rows that are due. On a
  free host that sleeps, an uptime monitor pinging `/health` every 5 minutes keeps it awake.
- **Rate limits** on every endpoint that causes an email (per IP, per address, and per account in the database).
- **Not built:** a daily send cap (left to you), email change, an unsubscribe link (transactional email only), calendar
  attachments, SMS.

### Doctor PMDC verification (how it works)

- **The number:** the PMDC register searches an exact number written like `12345-P` (digits, a hyphen, one letter; letters seen: P, N, S, D; four or five digits are usual). `12345P`, `12345/P` and `12345` find nothing there. PMDC publishes no format document, so the rule is deliberately broad: 3 to 7 digits and any one letter, any case, with an optional "PMDC", "PM&DC", "PMC" or "Reg. No." in front. Signup refuses anything else with an example. Existing doctors keep what they entered; a number that does not fit shows "Number not recognised" to the admin.
- **The check:** `POST /api/admin/doctors/{id}/pmdc-check` asks the register's free public search (the same call pmdc.pk makes; only the number is sent). Outcomes: `verified` (found, ACTIVE, name matches), `inactive`, `name_mismatch`, `not_found`, `format_invalid` (no request is made). If the register cannot be reached, nothing is changed and the admin is told so. A later check can take the badge away.
- **Name match:** every word of the shorter name must match a word of the longer one (about 88% alike, with the common spellings of Muhammad and Ahmad folded together), at least two words unless both names have one. The number is already unique, so this only guards against a typo or a borrowed number; it is not an identity check.
- **By hand:** `PUT /api/admin/doctors/{id}/pmdc-verified` with a reason of at least ten characters (for example after looking the doctor up on pmdc.pk). The reason stays on the profile, not on the public card or in the audit log.
- **Approval is separate:** approving never needs PMDC verification. Approval does try a check best-effort so a doctor who checks out gets the badge without another click; any failure is ignored.
- **Who sees what:** patients see the badge, its date and the "PMDC verified only" filter; never the number, the register's name or the note. The doctor sees their own status on `/profile`. The admin sees everything above.
- **Outside service:** `https://hospitals-inspections.pmdc.pk/api/DRC/GetData` (no key, no sign-in). Switch off with `PMDC_LOOKUP_ENABLED=0`; `DISABLE_PAID_SERVICES=1` switches it off too, so tests never call it. Rate limited per admin. The endpoint is PMDC's own website's search, not a documented API: it can change, which is why a failure is never read as "not verified".
- **Not built:** automatic re-checks on a schedule, checking at signup, or a check by CNIC or name.

## Module 2: Unified Patient Health Record Repository (UPHRR)

Reports, vitals, medicines and clinical notes were built earlier (see `docs/claude-code-brief.md`). This pass
added the structured record and the audit trail.

| ID | Feature | Status | Where |
|---|---|---|---|
| Structured allergies, diagnoses and long-term conditions | Tables, not free text, editable by the patient and by a doctor with an active grant | Done | `patient_health_entries` (migration 0017), `services/health_record.py`, `routers/health_record.py`; `HealthRecordPanel` on the patient dashboard ("My health record") and in the doctor's patient file. A doctor can add and change entries but not remove them; the patient sees who added each. Nothing is hard-deleted ("removed" hides, "resolved" keeps history) |
| The medication check uses the record | Active entries the knowledge base recognises reach MSCIE (`services/mscie/context.py`), labelled "health record (added by you / a doctor)". A word the check does not know is kept but marked "Not used by the check", never guessed at | Done | `services/health_record.recognised` |
| Audit log | Who viewed or changed whose record, and when | Done | `audit_logs` (migration 0017), `services/audit.py`. Logged: a doctor's view of a record area or a file (once per 10 minutes), one-time codes, access grants and endings, health entry add/change/remove, prescription confirm and cancel, safety overrides, admin approve/reject of doctors. A row holds no medical text. Not logged yet: the patient's own report uploads and deletes, logins |
| Patient access history | The patient sees who else opened or changed their record | Done | `GET /patient/access-history`, "Who has seen my record" on the patient dashboard |
| Body weight and height | Dated readings (kg or lb in, kg stored; height cm), patient or granted doctor; no default weight; patient edits own readings, a doctor only the ones they entered; audited | Done | `patient_body_measurements` (migration 0021), `services/body_measurements.py`, `services/body_record.py`, `routers/body_measurements.py`, `components/records/BodyMeasurementsPanel.tsx` |
| BMI and weight-change flags | WHO BMI bands (none under 18 or when pregnant; Asian-population note for doctors); loss flags from White 2012 AND/ASPEN chronic-illness criteria, gain by the same numbers as an app rule (demo); stale weight after 90 days (30 under 18), app rule (demo) | Done | `services/body_measurements.py`; shown to doctors only with the wording "for physician review" |
| Pregnancy status | A real field set by the patient or a granted doctor; "pregnant" expires after 10 months and counts as not recorded | Done | `services/pregnancy.py` (migration 0022); available to MSCIE, no rule reads it yet |
| Weight in MSCIE and ICSE | Per-kg dose checks (demo table from FDA labels), Cockcroft-Gault display only, "weight needed for dose check", a Body measurements section in the clinical summary | Done | `services/mscie/weight_doses.py`, `services/icse/body.py` |
| Family history | A fourth kind of structured entry, about a relative ("diabetes in my mother"), added by the patient or a doctor with access; shown on the record and the printable page; **never** read by the medication check, so a relative's condition cannot become the patient's | Done | `kind = family_history` (`services/health_record.py`, skipped in `services/mscie/context.py`); `tests/test_health_record.py` |
| Printable health record | The patient's own record on one page: personal details, weight, height and BMI, allergies, conditions, diagnoses, current medicines, recent vitals, with an advisory note; the browser's Print or Save as PDF | Done | `/dashboard/patient/print` (`components/patient/print/PatientRecordPrint.tsx`), linked as "Print my record" on the patient dashboard; reads only the signed-in patient's data through the existing endpoints; `tests/e2e/print-record.spec.ts` |
| Printed documents | The receipt and the health record print as flat white A4 pages under one shared letterhead (brand mark, document title, date); site header, side menu, footer and dev badge are hidden when printing (`.site-chrome` in `app/globals.css`). E-mails use the same graphite, white and single blue as the app, with no gradients | Done | `components/ui/PrintLetterhead.tsx`, `components/payments/PaymentReceipt.tsx`, `backend/services/email_templates.py`, `backend/assets/email-logo.png` |
| Versioning of record entries | Earlier values of an entry | Not built | Changes are in the audit log (that something changed, not the old value); clinical summaries are versioned (Module 3) |

## Module 3: Intelligent Clinical Summary Engine (ICSE)

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Extract diseases, medications, allergies and test results with NLP | Done | `services/icse/entities.py`, `services/biobert_service.py` |
| FE-2 | Concise, clinically relevant summaries for physician review | Done | `services/icse/summary.py`, `routers/clinical_summary.py` |
| FE-3 | Highlight critical flags: high-risk conditions, chronic illnesses, ongoing treatments | Done | `services/icse/flags.py`, `services/lab_rules.py` |
| FE-4 | Update summaries dynamically as new data is added | Done | `services/icse/versions.py` (fingerprints, regenerate) |

## Module 4: Medication Safety and Clinical Interaction Engine (MSCIE)

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Detect drug-drug interactions, drug-disease contraindications, allergy conflicts, dosage risks | Done | `services/mscie/engine.py`, CSV rules + DDInter |
| FE-2 | Real-time safety alerts with explanations before a prescription is confirmed | Done | `routers/mscie.py`, `components/dashboard/doctor/prescribe/` |
| FE-3 | Suggest safer alternatives | Done | `services/mscie/alternatives.py` |
| FE-4 | Rank alternatives (health profile, previous response, severity) | Done | `ranking_weights.csv` |
| FE-5 | Transparent reasoning, no automated decisions | Done | alert evidence + sources; score breakdown |
| FE-6 | Physician override and manual choice (human in the loop) | Done | written justification in `safety_overrides` |

## Module 5: Doctor Search and Appointment Booking

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Search doctors by specialization, location, availability, ratings, fees | Done | `GET /appointments/doctors` (query, specialty, city, consultation type, available today, max fee, min rating, sort); `components/doctors/DoctorFilters.tsx`. Ratings and next-open times are real; a doctor with no fee or rating is never matched by a fee or rating limit |
| FE-2 | Real-time availability for online or in-person consultations | Done | `services/scheduling.py`: weekly windows cut into slots (clinic time, UTC+5), `GET /appointments/doctors/{id}/slots`; taken and too-soon slots are shown closed; consultation types online / in clinic / home |
| FE-3b | Link for an online visit | The doctor adds an https meeting link to a booked online appointment; the patient is told, and gets the Join button only from 15 minutes before the start until the end (the link is not sent in the notification or shown earlier) | Done | `appointments.meeting_url` (migration 0025), `services/appointments.py` (`set_meeting_link`, `join_window_open`), `PUT /appointments/{id}`; no built-in video room: the link opens the doctor's own meeting tool |
| FE-3 | Book, reschedule or cancel appointments | Done | `services/appointments.py`; one live booking per doctor and time (database unique index plus a check); a patient cannot hold two overlapping visits; move/cancel only before the visit starts; the doctor completes, marks a no-show or cancels; completed visits can be rated once |
| FE-4 | Confirmations and reminders to patients and doctors | Done (in-app and email) | `services/notifications.py`, `GET /notifications`, `/notifications` page and bell: confirmation, move and cancel notices, plus 24-hour and 1-hour reminders for both people. Email or SMS needs a provider and is not configured |

## Module 6: On-Demand Doctor Home Visit Engine

For non-critical problems only. Rules decide who is offered a request; nothing diagnoses. Knowledge tables are a demo (`home_visit_*.csv`, source `HOME-DEMO`).

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Request a home consultation, ride-hailing style (request, offer, accept) | Done | Page `/emergency`, `routers/home_visits.py`, `services/home_visits/workflow.py`. Auto matching (the best doctor has 2 minutes, then the next, up to 5) or choosing one doctor (10 minutes); first accept wins (conditional UPDATE, partial unique indexes); a worker loop settles timeouts |
| FE-2 | Available doctors shown by location | Done | Browser Geolocation only ("Use my current location", accuracy shown) or typed latitude and longitude; Haversine straight-line distance, rounded to 0.5 km for doctors; no map, geocoding or routing service. Doctors set a base location and radius in `/profile` |
| FE-3 | Assignment by proximity, specialty, availability and suitability | Done | `matching.py`, weights 0.4 / 0.25 / 0.2 / 0.15 (`home_visit_weights.csv`), suitability table (`home_visit_suitability.csv`), availability from the doctor's weekly hours |
| FE-4 | Tracking: request status, arrival, consultation, closure | Done | `states.py` (offered, accepted, en_route, arrived, completed, closed; cancelled, declined, no_doctor_found, expired, referred_emergency), a timestamp, an audit row and notifications at every step; the doctor's summary (findings, advice, follow-up) closes the visit and is kept for the patient. The only time shown is the one the doctor types, labelled "doctor's estimate" |
| FE-5 | Restrict to non-critical cases and redirect emergencies | Done | `gate.py` runs the red-flag rules and an 11-question checklist before anything is saved or any doctor is shown: only "Call 1122 or go to the nearest emergency department." is returned. Clinic-only specialties get a clinic-booking answer. A doctor can refer to emergency care at any live step. A doctor who cancels before arriving (with a fixed reason, audited) sends the request back to matching: the next ranked doctor is offered it, never the one who cancelled, within the same 5 offers; after arriving, a cancel ends the visit |
| FE-5b | Ask for a female or a male doctor | Done | `doctor_gender` on the search and the request (`home_visit_requests.preferred_gender`): matching ranks only doctors of that gender and every later offer respects it; the doctor sets their gender in `/profile` and a home-visit fee with the home-visit settings; the choice list shows gender, the fee, the PMDC badge and a "demo" label for demo doctors |
| FE-6 | Privacy of location and contact details | Done | The offered doctor sees the reason and a rounded distance only; the matched doctor sees name, phone, address and coordinates while the visit is live; patients never see coordinates; an admin view is audited. Accepting a visit grants no record access |
| FE-7 | Payment for home visits | Not built | Out of scope for this module (decision) |
| FE-9 | Demo data for trying it | Done | `scripts/demo_dataset.py`: about 600 clearly marked synthetic doctors across ten cities with simulated PMDC verification, plus patients, appointments, lab reports and 294 home visits in every status but offered (see the brief, decisions 14 to 16) |
| FE-8 | Earlier requests | Done | Old `emergency_bookings` rows stay read-only and are shown as "recorded before the home-visit service"; nothing was copied |

## Module 7: Intelligent Symptom Analysis and Doctor Recommendation

Rules only, no AI: deterministic rules decide, which is also what AGENTS.md section 6 requires.

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Describe symptoms in free text and get the kind of specialist to see | Done | `POST /symptoms/check` (open to visitors, rate limited per IP), `services/symptom_checker.py`, tables `symptom_specialties.csv` and `specialties.csv`; `/symptoms` page. English only. Up to three specialties, each with the words that pointed to it; no match falls back to a general physician and says so |
| FE-2 | Red-flag symptoms get a hard emergency redirect | Done | `red_flags.csv` (chest pain, breathing, stroke signs, severe bleeding, loss of consciousness, seizure, self-harm, severe allergy, fever in a baby, sudden severe headache, overdose). A hit returns "Call 1122 or go to the nearest emergency department." with no specialist and no booking. A sign the patient says they do not have ("no chest pain", "never had a seizure") does not count; anything unclear is treated as a warning sign |
| FE-3 | Recommend verified doctors and link to booking | Done | Verified, active doctors of the suggested specialty, ranked by next opening, rating, then fee (`rank_doctors`); the same booking dialog as the doctor search, with the times that clash with the patient's own visits closed |
| FE-4 | Keep sessions for the admin | Done | `symptom_sessions` (migration 0016: text, red-flag ids, top specialty, user if signed in); `GET /api/admin/symptom-stats` returns counts only, shown on the admin dashboard. The text stays in the database and is never logged or shown to the admin |

Not built: an LLM classifier (not needed; the rules decide), languages other than English, Roman Urdu or Urdu. The tables are a demo knowledge base and have not been clinically reviewed.

## Module 8: Payment and Billing Management

| ID | Feature | Status | Where |
|---|---|---|---|
| FE-1 | Secure online payments for consultations, appointments and home visits | Partial | Consultations and appointments: Stripe Checkout at the doctor's fee (`services/payments.py`, `/payments`); the server sets the amount and only Stripe's signed webhook marks a payment paid. Home visits cannot be paid: payment is not part of the home-visit module (decision) |
| FE-2 | Third-party payment gateway | Done (test mode) | Stripe, hosted payment page, signed webhook, each event applied once. No live keys; no other gateway |
| FE-3 | Invoices, receipts and transaction history | Done | Payment history on `/payments`; printable receipt on `/payments/receipt?id=` (`GET /payments/{id}`, owner only) with invoice number and reference. A prototype receipt, not a tax invoice; no PDF export |
| FE-4 | Refunds, cancellations and payment status tracking | Done | Cancelling a paid appointment (patient or doctor) asks Stripe for a full refund: `REFUND_PENDING`, then `REFUNDED` only on Stripe's `charge.refunded` webhook. If the refund cannot be requested the cancellation stands and the payment shows `REFUND_FAILED` with the reference to quote to support. No partial refunds and no admin refund screen yet |

## Module 9: Unified Dashboard and Admin Panel

Dashboards exist for the patient, doctor and admin (see the brief).

| Item | Status | Where |
|---|---|---|
| Admin: doctor verification, account overview, recent activity | Done | `components/admin/` |
| Admin: alerts until acknowledged | Done | Five failed sign-ins on one real account in 15 minutes raise one alert (naming the account, never a password) that stays on `/admin` until an administrator acknowledges it; a good sign-in clears the count (`admin_alerts`, `login_failures`, migration 0025; `services/admin_alerts.py`; `GET /api/admin/alerts`, `POST .../acknowledge`). The per-account sign-in limit is the temporary lock |
| Text size control | Done | Three steps (100, 112.5, 125 percent) on every header, remembered on the device and applied before the first paint (`components/ui/TextSizeControl.tsx`) |
| Admin: audit log view with filters | Done | "Who accessed or changed records" on `/admin`: filter by action, role and patient number, 15 rows at a time (`GET /api/admin/audit-log`). Rows cannot be edited or deleted |
| Admin: symptom checker usage | Done | counts only (Module 7) |
| Admin: PMDC verification | Done | "All doctors and PMDC verification" on `/admin` (filter by approval, PMDC status, name or number) and a PMDC panel on every pending doctor: check on the register, decide by hand, open the PMDC site |
| Admin: payment confirmation | Removed on purpose | Only Stripe's signed webhook marks a payment paid (Module 8) |
| Report explainer | A report in everyday words, and questions about it | Done | `services/report_explainer.py`, `GET /patient/reports/{id}/explanation`, `POST .../ask`, "Your report in simple words" on the report page: where each result sits against the usual range (gauge), what the test is, what higher or lower can be linked to (`lab_meanings.csv`), explain-more per result and an ask box. Fixed rules decide; an AI may only re-word behind number and banned-phrase guards; emergencies get 1122, treatment and diagnosis questions are refused. Questions are not stored. Machine-generated note on every answer |
| Summarize a file | Read a photo, PDF or Word file for the Summarize page | Done | `POST /nlp/read-file` (`services/file_reader.py`), `components/summarize/FileReader.tsx`, `hooks/use-file-text.ts`: type, size and content checks, one OCR at a time, temporary file deleted, unsure numbers listed, HEIC accepted, any signed-in user, rate limited like AI calls |

## Phone app (`mobile/`)

An Expo (React Native) app for patients and doctors on the same server; administrators stay on the website. Built in eleven
phases (`docs/mobile-plan.md`): foundation, core infrastructure, authentication, the patient record, reports, doctors and
appointments with payments, symptoms and home visits, the doctor app, notifications, hardening, release.

| Area | In the app | Notes |
|---|---|---|
| Account | Sign up (patient, doctor), sign in, e-mail confirmation by link, forgot password, optional fingerprint or face unlock | Same endpoints as the website |
| Patient record | Health record, weight/height/BMI, blood pressure and sugar with charts, medicines with phone reminders, profile, prescriptions, one-time code for a doctor | The app shows values without a verdict |
| Reports | Camera, gallery or files; summary and plain-words explanation; questions; original file; text correction | Offline copy never holds reports |
| Doctors and money | Directory with server filters, booking, move, cancel, rate, join, Stripe Checkout in the browser (test mode), receipts | Needs one added endpoint: `GET /appointments/doctors/{id}` |
| Safety | Symptom checker (red flag shows only 1122), home visits with the safety checklist, live status | |
| Doctor | Appointments and meeting link, record by one-time code, medication check and prescriptions, home-visit offers and visits, weekly hours | The AI clinical summary stays on the website |
| Notifications | List and bell, push through Expo with generic text, tap opens the screen | Needs `PUSH_ENABLED=1`; no new table (uses `notification_tokens`) |
| Hardening | https only, safe links, no screenshots of health screens, no device logging, WCAG AA contrast, offline copy | `docs/mobile-hardening.md` |
| Release | EAS profiles, preflight, store texts, privacy page, user guide, demo script | `docs/mobile-release.md` |

