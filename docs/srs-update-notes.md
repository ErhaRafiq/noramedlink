# What changed in the updated SRS

The updated document is `SRS Nora MedLink (updated).docx`. It keeps the structure, numbering, tables and look of
`SRS Nora Medlink(final) (2) (2).pdf`: the cover, the table of contents, Chapter 1 (1.1 to 1.11), Chapter 2 (2.1 to 2.4), the
same table and figure captions, the same 14 mockups (M1 to M14) with their requirement tables (FR-1.1 to FR-14.4), and the
same non-functional and interface requirement numbers. The check behind it is in `docs/srs-compliance.md`.

## Changes you should know about

| Where | Before | Now | Why |
|---|---|---|---|
| 1.1, 1.4, 1.6, Table 3, Table 4, 1.10, UI-7, SEC-2 | A pharmacist works beside the doctor in the consultation | Doctor, patient and administrator only; the doctor decides and the safety engine is the second check; pharmacist listed as future work | The pharmacist role was never built (your decision) |
| Figures 1 to 5 | Use case diagrams including the pharmacist | Four diagrams (system, doctor, patient, administrator) redrawn for the roles and features that exist | Figures now match the system |
| Figures 6 to 19 | Mockups | Screenshots of the implemented screens (now Figures 5 to 18) | The requirement tables describe the system as built |
| 1.9, Table 2 | Flutter, Firebase, Google Maps, DrugBank, React.js, Android Studio | Next.js 16 and React 19, FastAPI, PostgreSQL on Neon, Stripe, Resend, DDInter, BioBERT, RapidOCR with real versions | Replaced during development (the reasons are in `docs/srs-compliance.md`) |
| FR-1.1 | A health score | Key health indicators, no single score | A score could be read as a diagnosis (AGENTS.md section 6) |
| FR-2.4 | Visit notes for appointments | The doctor's written summary for home visits | Ordinary appointments have no visit note |
| FR-4.2, FR-12.2 | Join a virtual consultation, video | A Join button from 15 minutes before an online visit, using the doctor's meeting link | Built after the first check; no built-in video room |
| FR-14.4 | Critical alerts until acknowledged | Built: repeated failed sign-ins raise an alert that stays until acknowledged | Built after the first check |
| UI-9 | Adjustable text size | Built: three steps, remembered on the device | Built after the first check |
| Module 2 FE-1 | Family history | Built as a fourth record kind, never used by the medicine check | Built after the first check |
| 1.7 modules | As planned | As built, including home visits, PMDC verification, the printable record and charts | |
| 2.3 | Targets only | The same targets, with measured results where they exist | PER-2 measured; ACE-1, USA-1 and REL-1 are stated as not yet measured |
| LI-3, LI-7 | | Added: synthetic demo data, and the safety tables are not clinically reviewed. The website is the main product; a phone app (React Native with Expo, Android first) was built after the first check and covers the patient and doctor flows, not the administrator | Honest limits |
| Phone app (new) | Native apps were a stated limit | `mobile/`: patient and doctor apps on the same server, with push notifications (generic lock-screen text), an offline copy of the patient's own record, screenshot blocking on health screens, https-only production builds. Written up in `docs/mobile-plan.md`, `docs/mobile-hardening.md`, `docs/mobile-release.md` | Built after the first check; not yet tried on a physical phone or on iOS |

## Before you submit

1. **Open the file in Word and update the table of contents.** The page numbers are filled in by Word when it opens the
   file (accept the "update fields" prompt, or right-click the table and choose Update Field).
2. **Re-run the plagiarism check.** Section 2.4.5 still holds the report from the previous version and says so.
3. **Show your supervisor the pharmacist change.** It is the largest difference from the version she approved.
4. **Check the cover.** Names, registration numbers and the supervisor are copied from the previous version.
