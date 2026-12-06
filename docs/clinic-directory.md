# Clinic directory: real clinics and doctors near the patient

Real Islamabad clinics and doctors, from Google Maps listings collected for the supervisor, shown on the home-visit
screen as a **separate list**: "Real clinics & doctors near you (unverified, not on Nora, call them directly)".

## The rules (tested)
- Own table `clinic_directory` (migration 0026), with no link to users, doctor profiles, requests or offers.
- They can **never** be sent a home-visit request, are never matched, and **never** show a PMDC badge. The matching
  flow (`services/home_visits`) does not import this code, and the API answer has no PMDC, verified, fee or request field.
- Read-only: one patient-only endpoint, `GET /home-visits/clinics?latitude=&longitude=&specialty=&limit=&offset=`,
  nearest first (straight line, 0.1 km). The patient's place is used for the answer and not saved.
- Shown after the safety questions pass (the doctor-choice step) and under the "no doctor found" result, never next to
  the 1122 notice. Each entry: name, group, address, tap-to-call or "No phone listed", "Google rating X (N reviews)",
  distance, "Open in Google Maps" (no embedded map), and the source line with the collection date.
- The registered demo doctors keep their "demo" label; only PMDC-verified, registered doctors take part in matching.

## The data
`data/islamabad_doctors_clean.csv` (title, category, address, phone, review_rating, review_count, latitude, longitude).
It is **not in git** (`data/` is ignored). The import skips, and reports, listings outside Islamabad, online-only ones with
no street address, and buildings that are not clinics; 423 of 426 rows are kept (26 have no phone, 21 no rating).

## Import
```
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py import --dry-run          # report only
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py import --target local
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py status --target local
backend\venv\Scripts\python.exe scripts\import_clinic_directory.py remove --target local     # only these rows
```
Repeating `import` updates rows and never duplicates them. For Neon add `--target neon --yes` (it reads
`NEON_DATABASE_URL` from your own `.env`). The database must be migrated to 0026 first (the API does that when it starts).

## Rolling it out to the live server (only when approved)
1. **Create a new Neon backup branch** and a **Contabo snapshot** first.
2. Send the source and rebuild (steps in `docs/deployment.md`, manual deploy); the API applies 0025 -> 0026 at start (additive).
3. From your laptop: `import --dry-run`, then `import --target neon --yes`, then `status --target neon`.
4. Rollback: `remove --target neon --yes` empties the list; the table can stay.
