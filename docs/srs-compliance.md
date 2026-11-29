# SRS compliance check

Checked on 2026-11-29 against `SRS Nora Medlink(final) (2) (2).pdf` (57 pages, Word 2016) and the code on `dev`
(commit `b116b9c`). Every row below was looked up in the code or in a running app, not assumed.

Statuses: **Met** (built and tested as written), **Met differently** (the need is met, by a different means than the SRS
named), **Partial** (built, with a stated gap), **Not built**.

## Result in one paragraph

All nine modules exist and work. Of the 57 numbered screen requirements (FR-1.1 to FR-14.4), 55 are Met, 1 is
Partial (FR-2.4) and 1 is Not built (FR-1.1, the health score, left out on purpose). Of the 42 module features (FE
items), 37 are Met and 5 are Partial (Module 2 FE-2 and FE-4; Module 8 FE-1; Module 9 FE-3 and FE-5). Four gaps found
in the first check were built afterwards: family history, the link for online visits, administrator alerts and the
text size control (migration 0025). Every non-functional
target that can be tested on a laptop was met; three could not be measured here (accuracy, registration time, uptime).
The largest gap is one decision: the SRS describes a **pharmacist** who works beside the doctor, and the project has
three roles (patient, doctor, administrator).

## What the SRS asks for that is not in the project

| # | SRS item | Status | What exists instead | Size to build |
|---|---|---|---|---|
| 1 | Pharmacist user class; doctor and pharmacist work together in a consultation (1.1, 1.10 items 2, 5, 7; Table 3; Table 4; UI-7; SEC-2; the pharmacist use-case diagram) | Not built | Two roles do the work: the doctor prescribes, and the safety engine checks every medicine before it is saved (that is the second layer the SRS wanted from the pharmacist) | Large (a fourth role, a shared consultation, live updates) |
| 2 | FR-1.1 health score on the dashboard | Not built | Flags to review, today's vitals, BMI. A single score was left out on purpose: a made-up number would look like a diagnosis | Small (but see the safety note below) |
| 3 | FR-4.2 "join consultation" link for virtual visits; FR-12.2 video | **Built after the first check** | The doctor adds an https link; the patient gets a Join button from 15 minutes before the start. There is no built-in video room: the link opens the doctor's own meeting tool | done |
| 4 | FR-14.4 critical system alerts for the administrator, kept until acknowledged; Table 4 "account locked after repeated failed logins, admin notified" | **Built after the first check** | Five failed sign-ins on one account raise an alert on `/admin` until acknowledged; the per-account sign-in limit is the temporary lock | done |
| 5 | UI-9 adjustable text size | **Built after the first check** | Three sizes on every header, remembered on the device | done |
| 6 | Module 2 FE-1 family history | **Built after the first check** | A fourth entry kind, never read by the medication check | done |
| 7 | Module 2 FE-4 version control of record entries | Not built | Every change is in the audit log (that something changed, not the old value); clinical summaries are versioned | Medium |
| 8 | Module 9 FE-3 administrators manage users, appointments and payments; FE-5 maintain the knowledge bases | Partial | The admin lists accounts, reviews and verifies doctors and reads the audit log. Knowledge tables are CSV files in the repository, not an admin screen. The admin cannot deactivate an account or edit appointments or payments (payment status is set only by Stripe, on purpose) | Medium |
| 9 | Module 8 FE-1 / Module 6 payment for home visits | Not built | Consultations and appointments are paid through Stripe; the home-visit fee is shown and settled with the doctor (a recorded decision) | Medium |

## What the SRS names that was replaced (Met differently)

| SRS says | Built | Why |
|---|---|---|
| Flutter mobile app (Android and iOS), HW-1, POR-1 | A responsive web app, tested at 390 px phone width, with a web manifest | One code base; no app store; every screen fits a phone |
| React.js, Express/Nest or FastAPI | Next.js 16 (React 19) with FastAPI | FastAPI was already one of the options; Next.js is React |
| DrugBank or OpenFDA, UMLS or RxNorm (SW-3, CI-3) | DDInter (an open interaction dataset) plus our own rule tables, held in the database folder | Works offline and has no key; every alert shows its rule and source. **Not** a live external call, so CI-3 "communicate with external medical databases" is met by a bundled dataset |
| Firebase Cloud Messaging (SW-7, CI-4) | In-app notifications, a bell with unread count, email through Resend, and browser notifications for medicine reminders | No Firebase project needed; email covers someone who is not signed in |
| Google Maps for distance (Module 6) | The browser's location (or typed latitude and longitude) and straight-line distance | No key, no cost, no map tiles; recorded as a decision |
| Cloud storage (S3 or Firebase) for reports | Uploaded files in the server's upload folder, with type, size and content checks | Enough for a prototype; moving to S3 is one change |

## Functional requirements, mockup by mockup

| Mockup | Requirement | Status | Evidence |
|---|---|---|---|
| M1 patient dashboard | FR-1.1 health score | Not built | left out on purpose (see the safety note below) |
| | FR-1.2 upcoming appointments | Met | "Next appointment" and an "Upcoming appointments" list |
| | FR-1.3 active medications | Met | "Medicines today" and the schedule card |
| | FR-1.4 quick actions | Met | Book appointment, find a doctor, summarize a report, home visit, print my record |
| | FR-1.5 reminders panel | Met | "Today's medicine schedule" and reminders, due soonest first |
| M2 appointments overview | FR-2.1 to FR-2.3 list, details, status | Met | Patient appointments section, status shown on each |
| | FR-2.4 recent visit summaries | Partial | Home visits carry the doctor's written summary; an ordinary appointment has no visit note |
| M3 doctor search | FR-3.1 to FR-3.4 | Met | `/doctors`: name, specialty, city, type, fee, gender, rating, "PMDC verified only", sort; only approved doctors are listed |
| M4 my appointments | FR-4.1 upcoming and past | Met | |
| | FR-4.2 join virtual consultation | Met | The Join button appears from 15 minutes before an online visit, when the doctor has added a link |
| | FR-4.3 reschedule | Met | Move or cancel before the visit starts |
| | FR-4.4 status tracking | Met | Booked, completed, missed, cancelled |
| M5 health records | FR-5.1 to FR-5.4 | Met | Blood group, allergies, conditions; uploads with type and size limits; access by one-time code only |
| M6 login | FR-6.1 to FR-6.4 | Met | Sign-in, role from the account, protected pages, HttpOnly session cookies that expire and refresh |
| M7 doctor overview | FR-7.1 to FR-7.4 | Met | Patient file after an unlock, active medicines, alerts, every view in the audit log |
| M8 EHR repository | FR-8.1 to FR-8.4 | Met | Reports by department, structured record, audit trail, patient's "Who has seen my record" |
| M9 clinical summary | FR-9.1 to FR-9.4 | Met | Summary, risk flags, suggested follow-ups, versions; labelled advisory |
| M10 medication safety | FR-10.1 to FR-10.4 | Met | Interaction, allergy, disease and dose checks; alternatives; override needs a written reason and is logged |
| M11 specialist discovery | FR-11.1 to FR-11.4 | Met | Same search plus the symptom checker's specialist list |
| M12 booking | FR-12.1, 12.3, 12.4 | Met | Open slots only, reason note, confirmation, clash checks |
| | FR-12.2 video or in person | Met | In clinic, online and home are offered; an online visit uses the doctor's meeting link |
| M13 symptom mapping | FR-13.1 to FR-13.4 | Met | `/symptoms`: text in, up to three specialties, emergency redirect, booking from the result |
| M14 admin panel | FR-14.1 to FR-14.3 | Met | Summary, charts, doctor review and PMDC check, audit log |
| | FR-14.4 critical alerts until acknowledged | Met | Alerts on `/admin` stay until an administrator acknowledges them |

## Modules (FE items)

| Module | Items | Met | Not Met |
|---|---|---|---|
| 1 Authentication and profiles | FE-1 to FE-4 | 4 | none |
| 2 Health record repository | FE-1 to FE-4 | 2 (FE-1, FE-3) | FE-2 visit notes and treatment plans (Partial), FE-4 version control (Partial: audit log yes, old values no) |
| 3 Clinical summary | FE-1 to FE-4 | 4 | none |
| 4 Medication safety | FE-1 to FE-6 | 6 | none |
| 5 Search and booking | FE-1 to FE-4 | 4 | none |
| 6 Home visits | FE-1 to FE-5 | 5 | none (payment for home visits is the one open point) |
| 7 Symptom analysis | FE-1 to FE-6 | 6 | none |
| 8 Payments | FE-1 to FE-4 | 3 | FE-1 is Partial: home-visit payment is not built |
| 9 Dashboard and admin | FE-1 to FE-5 | 3 (FE-1, FE-2, FE-4) | FE-3 and FE-5 are Partial |

## Non-functional requirements (measured on this laptop, 600 demo doctors in the database)

| ID | Target | Result | Status |
|---|---|---|---|
| PER-1 | Interaction check in 5 s | The rule engine runs in memory; the slowest knowledge test takes 0.5 s | Met |
| PER-2 | Dashboard and records in 2 s | Patient record calls 50 to 80 ms; doctor overview 65 ms; admin 60 to 75 ms; the doctor search over 600 doctors 0.8 s (1.1 s worst) | Met |
| PER-3 | Notifications in 5 s | Written in the same request as the event; e-mail sends on a short loop | Met (e-mail depends on the provider) |
| ACE-1 | Interaction accuracy 90% | The rules come from the DDInter dataset and our tables, each checked against its schema. A recall and precision measurement against a reference set has **not** been run | Not measured |
| ACE-2 | Summaries do not change original data | An AI summary containing a number that is not in the report is rejected | Met |
| USA-1 | Register in 30 to 45 s | Sign-up asks more than the SRS expected (PMDC number for doctors, confirmations); not timed | Not measured |
| USA-2 | 3 to 5 interactions for key actions | Booking is: search, pick a time, confirm | Met |
| REL-1 | 99% uptime | A free host that sleeps; not measured | Not measured |
| REL-2 | Fallback when an external service fails | PMDC, e-mail, OCR and AI each have a fallback or a "could not be reached" state that changes nothing | Met |
| SEC-1 to SEC-3 | Encrypted credentials, role-based access, authorized access only | bcrypt passwords, HttpOnly cookies, role checks on every route (a test fails if a route lacks one), 825 acceptance checks | Met |
| POR-1, POR-2 | Mobile and web, major browsers | Responsive web; browser tests run on desktop and phone sizes in Chromium only | Partial (one browser engine tested) |
| MAI-1 | Modular | Routers, services and knowledge tables are separate; each module has its own tests | Met |
| SCA-1, SCA-2 | Contrast, simple navigation, responsive | Neutral palette with one accent; no horizontal scroll on any page at 390 px | Met |

## External interfaces

Only the exceptions are listed; the other items were not found to differ from the SRS.

| Group | Not built | Met differently |
|---|---|---|
| UI-1 to UI-10 | UI-7 (shared doctor and pharmacist view; the pharmacist role is removed from the SRS) | |
| SW-1 to SW-10 | | SW-3 (bundled DDInter dataset instead of a live DrugBank or OpenFDA call), SW-7 (in-app, e-mail and browser notifications instead of cloud messaging) |
| HW-1 to HW-6 | | HW-1 (responsive web instead of native Android and iOS apps) |
| CI-1 to CI-10 | | CI-3 and CI-4 as for SW-3 and SW-7; CI-1 (HTTPS) holds on the host, local development uses HTTP |

## Safety note on the health score (item 2)

The project's own rule (AGENTS.md section 6) is that nothing may diagnose, and that every number shown to a patient has
a visible basis. A single "health score" is the one SRS item that works against that rule. If it is built, it should be a
plain count with its parts shown ("3 of 4 checks in range"), not a percentage of health.
