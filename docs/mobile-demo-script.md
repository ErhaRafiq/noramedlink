# Phone app demo script (about 12 minutes)

Run on the preview build of the Android app, signed in to the hosted demo server. All data is demonstration data: every name
starts "[DEMO]" and every e-mail ends `@demo.noramedlink.test`. Say so at the start. Passwords are in the project's `.env` as
`DEMO_<TARGET>_<ROLE>_PASSWORD`; do not show that file. See `docs/demo-script.md` for the website demo and the committee questions.

**Before:** two phones if you can (patient and doctor), or one phone and sign out between parts. Have location switched on.
Push needs `PUSH_ENABLED=1` on the server and the Firebase credentials in the build (`docs/mobile-release.md`).

## 1. Patient (6 minutes) - `patient-0001@demo.noramedlink.test`

1. **Sign in.** Show the **unlock with fingerprint** switch on Account.
2. **Home**: allergies, today's medicines, readings. Say the app shows numbers and never says good or bad.
3. **Health → Blood pressure and sugar**: add a reading, watch the chart move. Open **Health record**: allergies feed the medicine check.
4. **Reports**: add a report from the camera or files; open it and show the plain-words explanation and "ask a question". Say it is advice, not a diagnosis.
5. **Doctors → Recommend a specialist**: type "a sore throat and a mild fever" and show the suggested kind of doctor. Type "crushing chest pain" and show that only the emergency message and the **Call 1122** button appear: no doctors, no booking.
6. **Book**: open `doctor-0001`'s page, choose a time (clinic time), book. Show **My appointments**; show the Join button is not there yet for an online visit.
7. **Pay** (test mode): the Stripe page opens in the browser; use Stripe's test card; the app waits for confirmation.
8. **Home visit**: answer "yes" to one safety question to show the emergency message and "Nothing was saved". Start over, answer all "no", share location, send the request.
9. **Health → Share my record with a doctor**: make the one-time code and keep it on screen.

## 2. Doctor (5 minutes) - `doctor-0001@demo.noramedlink.test`

1. **Today**: the new appointment; add a meeting link.
2. **Visits**: the home-visit request arrives with no name, phone or address. **Accept**; now the contact details show. **I am on the way** with an estimate (the patient's phone shows "doctor's estimate"), **arrived**, **finished**, write the closing note.
3. **Patients**: type the patient's code. The record opens; point at the timer. Try the same code again: it is refused (single use).
4. **Write a prescription**: type a medicine the patient is allergic to; **Check for safety**; show the alert (what to do, why, source) and the alternatives; show **Confirm** is locked until a written reason of 20 characters is entered. Pick an alternative instead and confirm.
5. **End access.** The record closes. On the patient's phone: a notification arrives (push if configured), saying only that something happened; tap it and it opens the prescriptions.

## 3. Close (1 minute)

- Sign out on the patient phone: say the offline copy of the record is deleted.
- Mention what is not done: no account-deletion button yet, certificate pinning and an outside crash service were left as the team's decision, iOS needs an Apple account.

## If something fails during the demo

| Symptom | Likely cause | Fix |
|---|---|---|
| "Cannot reach Nora MedLink" | the hosted server is asleep (free hosting) | open the server address in a browser once, wait a minute, press Try again |
| No push arrives | `PUSH_ENABLED` not set, or no Firebase file in the build | show the in-app Notifications list instead |
| Stripe page does not open | payments not configured on the server | the screen says so; skip step 7 |
| Home visit says no doctor found | the demo doctors are outside the typed location | use a location in Islamabad (for example 33.6844, 73.0479) |
