# Nora MedLink mobile app: plan

The mobile app is a React Native app built with Expo (SDK 58, React Native 0.88, TypeScript, Expo Router). It lives in
`mobile/` in this repository and talks to the **same FastAPI backend** as the website. Expo project:
`irhaakhawajas-team/nora-medlink`.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Roles | Patient and doctor in the app; the administrator stays on the website | The SRS describes patient and doctor apps and an admin web console |
| Backend | No second backend. New endpoints only where the app needs them (push tokens, Phase 9) | One source of truth, one set of rules |
| Sign-in | The app calls FastAPI directly with the access token and refresh token (both already in the login reply), kept in `expo-secure-store` | The website keeps them in HttpOnly cookies; a phone has no cookies |
| Location | `mobile/` with its own `package.json`, excluded from the website's `tsc`, eslint and Render build | The website's checks and deployment must not change |
| Development | Development builds (EAS) for anything native; Expo Go only for quick UI checks | Expo recommends development builds for real apps |
| Medical rules | Unchanged: advisory only, never a diagnosis, the medicine check never reads family history, 1122 notice on red flags | `AGENTS.md` section 6 applies to the app too |
| Branches | One branch per phase (`mobile-phase-N`), merged into `dev` only when the phase is accepted | `AGENTS.md` |

## Phases

A phase is finished only when every exit check passes. The next phase does not start before that.

| # | Phase | What is built | Exit checks | Status |
|---|---|---|---|---|
| 1 | Foundation | Expo SDK 58 project, TypeScript strict, Expo Router, folder layout, env config, design tokens matching the website (Inter, graphite neutrals, one blue), lint and format, `app.json`, `eas.json` (development, preview, production) | `expo-doctor` clean, `tsc` and lint clean, Android bundle builds, website checks unaffected | Done |
| 2 | Core infrastructure | API client (bearer token, refresh rotation, timeouts, error mapping), secure session store, UI kit (Screen, Button, Input, Card, Badge, Alert, Skeleton, EmptyState), role-based navigation shell, auth guard, offline banner | Unit tests for the API client and session; a signed-out user cannot reach any private screen | Done |
| 3 | Authentication | Sign in, sign up (patient, doctor), e-mail confirmation by deep link, forgot and reset password, session restore, sign out, optional biometric unlock | Every case in the website's `auth` tests passes on the app: wrong password, locked-out alert, expired session, refresh | Done |
| 4 | Patient record | Dashboard, profile, health record (allergies, conditions, diagnoses, family history), weight, height and BMI, blood pressure and sugar with charts, medicine reminders with local notifications | Each screen shows what the website shows for the same account; reminders fire on a device | Done |
| 5 | Reports | Upload from camera, gallery or files, report list and search, plain-language explanation, validation status, report detail | A photographed report goes through OCR and appears with its summary; wrong file types and large files are refused clearly | Done |
| 6 | Doctors and appointments | Doctor search and filters, doctor profile, slot booking, my appointments, move, cancel, rate, join an online visit, payments through Stripe Checkout in an in-app browser, receipts | Book, move, cancel and pay on a device end to end; the join window opens only 15 minutes before | Done |
| 7 | Symptoms, safety, home visits | Symptom checker with the 1122 notice, home visit request with the gate checklist, location, doctor choice or matching, live status and cancel (the medicine-safety check moved to phase 8: its endpoint is for doctors) | Red-flag input never shows a booking; a home visit runs from request to closed | Done |
| 8 | Doctor app | Doctor home with appointments and the meeting link, open a patient's record with the one-time code, record view, medication check and prescriptions, home-visit offers and visits, weekly hours; the patient side of the code and prescriptions | A doctor sees nothing without a valid code; every doctor flow from the website works (the AI clinical summary is left to the website) | Done |
| 9 | Notifications | In-app list with read, read all, remove and filter; the bell with the unread count; push notifications through the Expo push service with generic lock-screen text; tapping one opens the right screen. Backend: a device-registration endpoint and a push worker on the existing `notification_tokens` table (no migration was needed) | A push arrives for a booking, a move and a reminder, and opens the right screen | Done in code; the push arriving on a phone needs the device test |
| 10 | Hardening | Security review (storage, logging, screenshots of sensitive screens, certificate and TLS checks), performance (lists, images, startup), accessibility (text size, screen reader, contrast), offline cache for the record, crash reporting, automated tests (unit, component, end-to-end) | All automated tests pass; no sensitive data in logs; start-up and list scrolling measured and recorded | Done in code; start-up time and the screen-reader walk-through need a phone |
| 11 | Release | EAS profiles, update channels, release preflight, store texts, privacy policy page, user guide, demo script, docs updated. The builds themselves need your Expo login | A fresh install of the preview build runs the full demo script | Prepared; the build and the device run need your accounts (`docs/mobile-release.md`) |

## What needs you

- Run `eas login` once on this computer (account `irhaakhawajas-team`). Nothing in the plan needs the password or a token
  in the chat. Linking the project (`eas init`) and every cloud build need that login.
- A real phone (Android is enough for the demo) with the development build installed, from Phase 2 on.
- For iOS builds: an Apple developer account. Without one the app is Android only (a limit to state in the SRS).
- For push (Phase 9): the Firebase (FCM) credentials that Expo asks for when the Android build is set up.

## Notes from phase 3

- **E-mail links and the app.** The confirmation e-mail carries a web link (`FRONTEND_ORIGIN/verify-email?token=...`).
  The app has the route `noramedlink://verify-email?token=...` and confirms the address from it, but a phone only opens
  the app from an ordinary https link when the website's domain is tied to the app (Android App Links, iOS Universal
  Links). That needs the hosted address and is done in phase 11. Until then the link opens the website in the phone's
  browser, which confirms the address too, and the app checks again when it comes back to the front, so the banner goes
  away by itself.
- **Biometric unlock** is optional, per phone, and off after sign-out. It protects the app screen, not the stored tokens
  (those are in the Keychain or Keystore and only readable while the phone is unlocked).
- **Not in the app:** administrator sign-up (never public) and changing e-mail or password while signed in (the website
  does not have them either).

## Notes from phase 4

- **What a reminder is.** On the server a reminder is one dated dose (as on the website): the app creates it, lists today's
  doses, and marks them taken or skipped. The server has no way to delete a reminder or repeat one, so "every day" is a
  repeating notification that lives **on the phone** and is shown under "Ringing on this phone", where each one can be
  stopped. Each day's dose is recorded when the person marks it as taken.
- **Lock-screen privacy.** The notification text is fixed ("Time for your medicine. Open Nora MedLink to see which one.").
  The medicine name is kept in the notification's data for the in-app list and never on the lock screen.
- **No judging of values.** The app shows blood pressure, sugar and BMI with trends, but never says a value is normal, high
  or low. The only checks on the entry forms catch typing mistakes (for example 1200 for 120).
- **Stored text.** Blood pressure is stored as `120/80` and sugar as `95` (no units; the screens say mmHg and mg/dL),
  because the server parses those forms. The server returns only the 10 newest blood-pressure and sugar readings.
- **Charts** are drawn with `react-native-svg`, kept quiet like the website's, and each has a text summary for screen
  readers. A chart appears from two readings.
- **Moved to later phases:** health flags from reports (phase 5), appointments on the dashboard (phase 6), push
  notifications and deep links from notifications (phase 9).

## Notes from phase 5

- **Words for a report's status** are the website's: "No rule alerts" (never "safe", because it only means no fixed rule
  fired), "Caution", "High risk", "Not validated". A summary says who wrote it: fixed rules, or an AI model with its
  warning that it can be wrong. The simple-words explanation is always labelled as written by a program, not a doctor.
- **Files.** A photo, a gallery picture or a file can be uploaded (PDF, Word, JPG, PNG, WebP, HEIC, TIFF, up to 10 MB), and
  the same checks run on the phone first and on the server after. The gallery uses the phone's own picker, so no photo
  permission is needed; the camera asks only when used. The original file is shown through a signed link that lasts 10
  minutes, so the app asks for a fresh link each time the file is opened.
- **Reading takes time.** OCR and the summary can take about a minute, so the upload waits up to 3 minutes and says so. A
  report the server could not read is still saved: the detail screen offers "Read it again" and typing the text by hand.
- **Correcting the text** rebuilds the summary and the explanation (it is the same call the website uses) and marks the
  report as checked by the patient.
- **Health flags** (deferred from phase 4) are now on Home and at the top of the Reports tab.
- **Not in the app yet:** the website's results-by-department tiles and the "Extracted values" table (the explanation and
  summary cover the same ground on a small screen).

## Notes from phase 6

- **The Doctors tab holds more than the directory:** the directory, a doctor's page, booking, "My appointments" and
  "Payments" are all inside it (each a screen with a back button). Home shows the next appointment.
- **Backend addition.** `GET /appointments/doctors/{id}` returns one verified doctor, the same public data as the list, and
  404 for anyone not approved. The app needs it to open a doctor's page without loading the whole directory (the list is
  capped at 100 and the demo has 600 doctors). It is additive, in the route audit with its reason, and has a test.
- **Times are clinic time (PKT)**, whatever the phone's zone is, and are written from parts so the phone and Node agree.
- **Paging.** The server lists appointments newest first, 20 at a time, so the soonest upcoming visit can be on a later
  page. The app fetches the remaining pages by itself before it sorts, so "next appointment" is never wrong.
- **Filters are on the server** (search, specialty, type of visit, available today, PMDC verified, city, highest fee,
  gender, rating, sort) and sit behind one "Filters" button with a count, so the doctors come first on a small screen.
- **Online visits.** The server sends the meeting link only from 15 minutes before the start; the app says whether a link
  exists and when the Join button appears. Joining opens the doctor's link outside the app.
- **Paying.** The app asks the server to start a Stripe Checkout and opens Stripe's own page in the phone's browser. Card
  details never touch the app. When the person returns, the payment is asked for until Stripe has confirmed it with the
  server (a webhook, a few seconds), and the screen says "waiting for confirmation" rather than claim success or failure if
  that takes long. The whole prototype is in Stripe test mode, and the screens say so. If payment is not set up on the
  server, the server's message is shown and nothing opens.
- **Booking a home visit through the directory** works as on the website (the doctor must offer it). The urgent home-visit
  request, with the safety checklist and matching, is phase 7.
- **PMDC badge.** Shown only where true. A demo doctor also shows "demo", and the doctor's page says that the verification
  was simulated.

## Notes from phase 7

- **Medicine safety moved to phase 8.** The medication check is `POST /doctor/patients/{id}/medication-check`, a doctor-only
  endpoint, so its result screens belong with the doctor app. Nothing in the patient app judges medicines.
- **Recommend a specialist** (Doctors tab; formerly "Symptom checker"). Posts the words to `/symptoms/check`. A red flag shows only the emergency notice,
  the warning signs found and a "Call 1122" button: no doctors, no booking. Otherwise it names the kind of doctor to see
  first, the words that pointed there, approved doctors of that kind, and the server's advisory (not a diagnosis). The
  result never says "safe".
- **Home visits** (Doctors tab). One live request at a time, as on the website. The form asks the reason, every safety
  question (yes or no), the place, the address, a phone number, the doctor's gender and either automatic matching or a
  chosen doctor from a search. The server runs the emergency gate first: a "yes", or a red flag in the reason, saves
  nothing and shows only the 1122 notice. A problem better seen in a clinic points to the doctor directory.
- **Location.** From the phone with `expo-location`, asked for only when the person presses the button (while in use, no
  background location). The accuracy is shown. If it is refused or switched off the screen says so and the coordinates
  can be typed. A doctor's search is thrown away when the request changes, so a doctor found for one place is never sent
  another. Straight-line distance only, as on the server.
- **Live status.** The visit page asks again every 8 seconds while the visit is live, shows the doctor, the estimate
  labelled "doctor's estimate", the steps reached and a countdown to the end of the offer window, and can be cancelled
  (after a confirmation) until the doctor arrives. Endings that are not a success say what happened in plain words.
- **Not verified on a device.** Location permission prompts, the real GPS accuracy and the dialler opening for 1122.

## Notes from phase 8

- **Tabs for a doctor:** Today (appointments), Patients (the code box, records open now), Visits (home visits), Account
  (with Weekly hours). Admin stays on the website.
- **Nothing without a code.** A record opens only after the patient's one-time code is entered; the code works once. The
  record screen asks the server every time, and when access has ended it shows only "Access has ended" and none of the
  record. Readings are shown as written: the app does not judge them. Ending access needs a confirmation.
- **The patient's side** (Health tab): "Share my record with a doctor" makes the code and counts down its life from the
  moment it arrives; "My prescriptions" lists what doctors wrote, with a cancelled one marked cancelled.
- **Medication check and prescribing.** Alerts show their severity, what to do, why (the record) and the source. "No rule
  alerts" is never worded as safe, a medicine the knowledge does not contain is named, and the server's note is shown.
  A high-risk alert needs a written reason of at least 20 characters. Any change after a check makes the check out of date
  and hides Confirm until it is checked again. Alternatives can replace a medicine ("Use instead"). The FDA label text and
  the per-factor score breakdown of the website are not in the app.
- **Appointments.** The doctor's Today list is the website's overview (the 30 most recent, with the patient's name).
  A doctor can mark an appointment completed, no-show or cancelled (cancel is confirmed) and set, change or remove the
  meeting link of an online visit (it must start with https://; the patient sees it from 15 minutes before).
- **Home visits (doctor).** Offers show no name, phone or address until accepted and refresh every 10 seconds with a
  countdown. An accepted visit shows the contact, offers Call and Open in maps, and walks on the way (optional estimate),
  arrived, finished, and a closing note that needs findings, advice and follow-up. "I cannot do this visit" asks for a
  reason (before arriving the request goes to the next doctor). Emergency referral is confirmed. After a visit ends the
  phone number and address are gone from the card. Settings: on or off, distance, base place (phone location or typed), fee.
- **Weekly hours** use the same rules as the website (no overlap, at most four windows a day, a window at least one
  appointment long) and say that times are clinic time.
- **Not in the app:** the AI clinical summary (the website has it), editing a patient's record as a doctor, body-measurement
  entry for a patient.
- **Not verified on a device:** the phone location for the base place, Call and Open in maps, opening the meeting link.

## Notes from phase 9

- **No migration.** The baseline migration already created `notification_tokens` (user, token, platform, last seen) and
  nothing used it, so the one additive migration this plan expected was not needed. The database stays at 0025.
- **Backend.** `POST /notifications/devices` registers a phone (only an Expo push token is accepted, and a phone that
  another person registered moves to the new person), `POST /notifications/devices/remove` forgets it (only its owner can),
  and a loop started with the server (`services/push.py`) pushes notifications that are due, unread and not yet pushed.
  A person keeps at most their 5 newest phones. A reminder is pushed when it falls due. Anything that fell due more than 30
  minutes ago is never pushed, and Expo's "device not registered" answer removes the phone. A network or server failure
  is retried while the notification is still fresh. Sending is **off unless `PUSH_ENABLED=1`** (and always off in tests).
- **Lock screen.** A push says only "Nora MedLink: You have an update about an appointment." (or a home visit, a payment, your
  health record, or a new notification). No name, time, medicine or reason is in it. The data it carries is the
  notification's id and kind; the app reads the real text from the server after the tap.
- **In the app.** The bell (Home, Today and Account) shows the unread count and opens the list. The list has All and Unread,
  mark as read, mark all as read, remove, show more, and a card to switch push on or off for this phone. Tapping a push
  (also when it opens the app from closed) opens the screen it is about and marks it read; one the app does not know opens
  the list. A tapped medicine reminder opens the medicines. A notification that arrives while the app is open shows as a banner.
- **Whose phone it is.** Switching push on records which person did it. Signing out stops pushes to the phone; signing in
  again as the same person registers it again, and signing in as someone else does nothing until they switch it on.
  A session that ended on its own (not by signing out) is not released: the server moves the phone to whoever registers it next.
- **What the user must do for a real push.** Run `eas init` once (the push address needs the Expo project id) and make a
  development build; Expo Go cannot receive remote pushes on Android. On the server set `PUSH_ENABLED=1`.
- **Not verified on a device:** a push arriving, its text on the lock screen, a tap opening the screen, the permission prompt,
  and the Android channel. Expo's delivery receipts are not checked (an accepted push is treated as sent).

## Notes from phase 10

The full review, with what was changed and what was measured, is `docs/mobile-hardening.md`. In short: a production build
now refuses `http://`; links from outside are opened only when they are safe `https` addresses; 18 screens block screenshots;
the app writes nothing to the console in a release build; an error shows a calm page and goes to one place; the theme passes
WCAG AA (four failures found and fixed); every control on 13 main screens has a name; assets fell from 11 MB to 2.4 MB;
long lists draw 20 at a time; and a patient's own record can be read offline from a private, short-lived copy that is deleted on
sign-out. Not done on purpose: certificate pinning, and an outside crash service (both are the team's decision).

## Notes from phase 11

What can be done without the Expo account is done and tested: `npm run preflight` (9 of 14 items ready; the other five need
you: the Expo project id, the hosted https server address, the privacy page's public address, Android push credentials, and the
updates channel that follows from the project id), `expo-updates` with a `preview` and a `production` channel (off until the
project id is set), the Firebase file hook for push, the website's `/privacy` page, store texts and data-safety answers,
the user guide and the demo script. The exact commands, in order, are in `docs/mobile-release.md`.

**Not possible from here and why:** an EAS build needs `eas login`; an install on a phone needs the build; iOS needs an
Apple Developer account. The two measurements still owed from phase 10 (start-up time, a TalkBack walk through) are taken on
the first preview build.

**A real blocker for the public stores, not for the committee's APK:** Apple and Google require an in-app way to delete an
account. The prototype has none, so the privacy policy says to ask the team. It is a backend feature that deletes data, so it
was not built without asking.

