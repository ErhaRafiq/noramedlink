# Store listing texts for the phone app

Written to be pasted into Google Play Console and App Store Connect. Everything here describes what the app does today.

## Names and basics

| | |
|---|---|
| App name | Nora MedLink |
| Short description (80 characters) | Your health record, reports and doctors in one place. Advisory only. |
| Category | Medical |
| Age rating | Medical information. Not for emergencies. Suitable for adults; no violence, gambling or user-to-user chat |
| Privacy policy | `https://<your website>/privacy` (the page `/privacy` of this project's website) |
| Support e-mail | to be added by the team |
| Price | Free |

## Full description

Nora MedLink keeps your health story in one place, so it is easier to explain it in a short appointment.

**For patients**
- Keep your health record: allergies, long-term conditions, diagnoses, family history, weight and height, blood pressure and sugar readings, with charts.
- Add a report from your camera, gallery or files. It is read, filed, and explained in everyday words, and the figures outside the usual range are pointed out.
- Medicine reminders on your phone, with a lock screen that never shows the medicine's name.
- Find a doctor, see their fee and times, book, move or cancel, rate a visit, and pay. Online visits open from 15 minutes before the start.
- A symptom checker that suggests which kind of doctor to see first. If you describe a warning sign, it shows only the emergency message.
- Ask for a doctor at home for a problem that is not an emergency, and follow the request until the visit is closed.
- Give a doctor a one-time code to open your record for one consultation. You are told every time it is opened.
- Read your record offline from a private copy that is deleted when you sign out.

**For doctors**
- See your appointments, add a meeting link, and mark visits completed or missed.
- Open a patient's record only with their one-time code, for a short time.
- Write a prescription with a medication safety check (allergies, interactions, duplicates, doses), written reasons for high-risk alerts, and alternatives.
- Receive and run home-visit requests, and set your weekly hours.

**Important:** summaries, flags, the symptom checker and the medicine check are advisory and are not a diagnosis. In an emergency call 1122. Nora MedLink is not an ambulance or emergency service. It is a final-year university project and uses demonstration data in places.

## Notes for the reviewer

Nora MedLink is an academic prototype with a demonstration database. Sign in with the demo accounts (create them with the demo seed on the hosted server and put their details in the console's "App access" form):

- Patient: `patient-0001@demo.noramedlink.test`
- Doctor: `doctor-0001@demo.noramedlink.test`

Passwords are in the project's `.env` as `DEMO_<TARGET>_<ROLE>_PASSWORD`; do not paste them anywhere public. Payments run in Stripe's test mode. The medication knowledge base is a demonstration, not clinically reviewed. Administrators use the website, not the app.

## Google Play: Data safety answers

| Question | Answer |
|---|---|
| Does the app collect or share user data? | Collects: yes. Shares with third parties: only the service providers below, to run the app (not for advertising) |
| Is data encrypted in transit? | Yes (https only in the production build) |
| Can users ask for data to be deleted? | Not in the app yet (see `docs/mobile-release.md`). Answer honestly until the deletion feature exists |
| Personal info: name, e-mail, phone, other IDs (CNIC) | Collected; required for account; not shared except e-mail with the e-mail provider |
| Health info: health records, medicines, readings | Collected; app functionality; processed by the server; the text of a report may go to an AI provider with identifiers removed |
| Location: approximate and precise | Collected only when the user asks for a home visit (or a doctor sets a base place); app functionality; not stored after the request except as the request's place, visible to the matched doctor |
| Photos and files | Collected only for reports the user adds; app functionality |
| Financial info | Not collected by the app; Stripe takes card details on its own page |
| App activity: symptom checker text | Collected; app functionality and aggregate counts |
| Device or other IDs: push address | Collected only if the user switches push on; app functionality |
| Is data collection required or optional? | Account and health data: required to use the app. Location, camera, photos, push: optional |

## Apple: privacy nutrition labels

Data linked to the user: contact info (name, e-mail, phone), health and fitness (health records, vitals), sensitive info (CNIC), user content (reports, photos), identifiers (push address, if switched on), precise location (only when asked for a home visit), purchases (payment status, not card numbers). Not used for tracking. Not used for advertising.

## Screenshots to take (on the preview build, with demo data)

1. Home (patient): greeting, allergies, next appointment.
2. Blood pressure and sugar with the chart.
3. A report with its plain-words explanation.
4. Doctor directory and a doctor's page.
5. Symptom checker result.
6. Home-visit request and live status.
7. Doctor: patient record opened with a code.
8. Doctor: prescription with a safety alert.
Health screens block screenshots, so make a separate preview build for this with `EXPO_PUBLIC_ALLOW_SCREENSHOTS=1` (an EAS variable on the `preview` environment) and take them on demo data. A production build ignores that setting and always blocks them. Remove the variable again afterwards.
