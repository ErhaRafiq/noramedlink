# Demo script and committee questions

A 15-minute walk through Nora MedLink for the final-year committee, then honest answers to the questions most likely to
come up. Everything shown uses the demo data (`scripts/demo_dataset.py`): every name starts "[DEMO]", every email ends
`@demo.noramedlink.test`, and the doctors' PMDC numbers are made up. Say so at the start.

## Before the demo (5 minutes)

1. Start the backend and the frontend on the database you will show (local or Neon). Open `http://localhost:3000`
   (use `localhost`, not `127.0.0.1`).
2. Sign in once as each of the three roles in separate browser profiles (or private windows) so nothing waits on a login.
3. Passwords are in `.env` as `DEMO_LOCAL_*_PASSWORD` (local) or `DEMO_NEON_*_PASSWORD` (Neon). Do not show that file.
4. Keep the phone-width view in mind: open one page in a narrow window to show it fits.
5. Optional: a real PMDC number you know, to show the live register check (admin, step 3).

| Role | Email |
|---|---|
| Patient | `patient-0001@demo.noramedlink.test` |
| Doctor | `doctor-0001@demo.noramedlink.test` (General Physician, F-6 Islamabad, on duty around the clock) |
| Admin | `admin@demo.noramedlink.test` |

## 1. The patient (5 minutes)

1. **Overview** (`/dashboard/patient`): today's vitals, medicines, next appointment, flags to review.
2. **Weight, height and BMI** ("Weight and height" card): dated readings, the BMI figure, the weight-change flag and the
   pregnancy status. Point out that the patient sees the number and a plain note; the doctor sees the WHO band.
3. **Vitals trend**: the blood pressure and sugar lines drawn from the readings.
4. **Upload a report**: a lab report is read (OCR), filed under a department and explained in plain words, with the
   figures that are outside the usual range highlighted. Say that it is advisory and never a diagnosis.
5. **Health flags and the medicine check**: allergies and conditions from the structured health record feed the
   medication safety check.
6. **Find a doctor** (`/doctors`): filters (name, specialty, city, consultation type, maximum fee, gender, minimum rating, "PMDC verified only"), the badge.
7. **Print my record** (quick link at the top): the whole record on one page, with BMI, ready to print or save as PDF.
8. **Share with a doctor**: generate the one-time code. The patient decides who sees the file, and "Who has seen my
   record" lists every view.

## 2. The doctor (4 minutes)

1. **Dashboard** (`/dashboard/doctor`): appointment numbers, the weekday chart and the outcomes list.
2. **Unlock a file** with the patient's one-time code. Show the patient file, the clinical summary, the health record
   and the body measurements with BMI and its band.
3. **Prescribe**: the medicine check (allergy, interaction and dose alerts) before the prescription is saved.
4. **Home visits**: the doctor's offers, accept within two minutes, the visit steps, the written report. The doctor
   can switch home visits on and off and set the radius and hours in `/profile`.

## 3. The admin (3 minutes)

1. **Summary and charts** (`/admin`): counts, appointments and sign-ups over 30 days, doctors by city.
2. **Doctor review**: approve or reject a waiting doctor.
3. **PMDC verification**: open a doctor's PMDC panel and press "Check again". For the demo doctors this says the
   verification is simulated; for a real signup it asks the PMDC public register (only the number is sent).
4. **Audit log**: who opened or changed whose record, and when.

## 4. The emergency path (2 minutes)

Patient: `/emergency`, type "I have chest pain". The app does not look for a doctor; it says to call 1122. Then a
non-emergency request near F-6 (latitude 33.7295, longitude 73.0757) offers ranked nearby doctors with their home-visit
fees. Choose Dr. Khalid Rana, switch to the doctor window and accept.

## Questions to expect

**"Where is the patient's BMI?"** In the "Weight and height" card on the patient dashboard, and in the doctor's body
measurements after the patient unlocks the file. BMI is weight divided by height squared. The doctor also sees the WHO
band (under 18.5, 18.5 to 24.9, 25 to 29.9, 30 and over) with a note that Asian populations use lower cut-offs. No band
is shown for under-18s (they need BMI-for-age charts) or for pregnant patients.

**"Are these real doctors?"** No. The 600 demo doctors are invented and marked "[DEMO]". The PMDC verification flow is
real: a real doctor signs up with their own number and an administrator's check runs against the public register.

**"Is it a medical device? Does it diagnose?"** No. It is an academic prototype. Every summary and flag is advisory and
says to check with a clinician. The suitability table, ranking weights and safety checklist for home visits have not been
reviewed by a clinician.

**"Who can see a patient's data?"** Only the patient, and a doctor the patient gave a one-time code for one consultation.
Every view and change is in the audit log, which the patient can read.

**"What about payment?"** Consultations and appointments pay through Stripe Checkout in test mode at the doctor's fee;
only Stripe's signed webhook marks a payment paid. Home visits are not paid in the app (a decision; the fee is shown and
settled with the doctor).

**"What would you add next?"** Home-visit payment, automatic PMDC re-checks on a schedule, versioning of record entries
(the audit log shows that something changed, not the old value), a clinician review of the safety tables, Urdu and Roman
Urdu, and BMI-for-age for children.

## Known limits (say them before they are found)

- The demo data is synthetic; the PMDC badge on demo doctors is simulated.
- Home-visit location comes from the browser (or typed coordinates) and is shown only to the chosen doctor.
- OCR and summaries run without a paid AI key by default and use fixed rules; quality on poor photos varies.
- Email works only with a Resend key, and never goes to a demo address.
- It is a prototype on a free host; the first request after idle can be slow.
