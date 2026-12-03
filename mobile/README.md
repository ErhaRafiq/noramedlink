# Nora MedLink mobile app

React Native with Expo (SDK 58, React Native 0.88, React 19, TypeScript strict, Expo Router). It talks to the same
FastAPI backend as the website. The plan and the phases are in [`../docs/mobile-plan.md`](../docs/mobile-plan.md).

Expo project: `irhaakhawajas-team/nora-medlink`.

## Run it

```bash
cd mobile
npm install
cp .env.example .env        # then put your computer's address in EXPO_PUBLIC_API_URL
npm start
```

The backend must be running and reachable from the phone (same Wi-Fi). A phone cannot use `localhost`: use your
computer's address (`ipconfig`, the IPv4 line), for example `http://192.168.1.10:8000`. On the Android emulator use
`http://10.0.2.2:8000`. Start the backend with `--host 0.0.0.0` so other devices on the network can reach it, and allow
port 8000 through the firewall.

## Checks

| Command | What it checks |
|---|---|
| `npm run typecheck` | TypeScript (strict) |
| `npm run lint` | ESLint (`eslint-config-expo`) |
| `npm run format:check` | Prettier |
| `npm run doctor` | Expo's project health check (`expo-doctor`): dependency versions match the SDK, config is valid |
| `npm test` | Unit and component tests (jest-expo, Testing Library): API client, session, role guard, sign-in, UI kit |
| `npm run test:live` | The API client against a real running backend (see below); not part of `npm run check` |
| `npm run check` | Type-check, lint, format and tests together |

### Live contract test

`npm run test:live` talks to a real backend: token rotation, five parallel refreshes, sign-out, sign-up and reset, the
patient's health data, and the report endpoints (it uploads a real sample lab PDF from `ocr_samples/`). Start the backend
with `DISABLE_PAID_SERVICES=1`, then:

```bash
LIVE_API_URL=http://127.0.0.1:8000 npm run test:live
```

Every live test uses a throwaway user whose **e-mail and full name both start with `phase0-test-`** (the acceptance cleanup
deletes only users where both do) and its own client address, so the demo accounts are never touched and the per-address
and per-account limits are not shared. The acceptance run (`tests/acceptance_test.py`) deletes those users, and the admin
notifications about their sign-up, afterwards.

The doctor, booking and payment tests (`live-care.test.ts`) need a verified doctor, so they create a throwaway doctor and
have the demo administrator approve it. They run only when you give the administrator's sign-in:

```bash
LIVE_API_URL=http://127.0.0.1:8000 LIVE_ADMIN_EMAIL=admin@demo.noramedlink.test LIVE_ADMIN_PASSWORD=... npm run test:live
```

## Structure

```
src/app/          Screens and navigation (Expo Router: one file is one route)
src/config/       Environment values, checked once at start (env.ts)
src/constants/    Design tokens (theme.ts): the website's graphite neutrals and single blue
src/hooks/        Shared hooks (use-theme.ts)
assets/images/    Icon, adaptive icon, splash
app.config.ts     App configuration; EAS sets APP_VARIANT per profile
eas.json          Build profiles: development, preview, production
```

## Builds (EAS)

Sign in once with `eas login` (account `irhaakhawajas-team`), then `eas init` links this folder to the Expo project.

| Profile | For | Output |
|---|---|---|
| `development` | Daily work on a phone: a build with the Expo dev client | Android APK |
| `preview` | Handing a working build to the committee or testers | Android APK |
| `production` | The release | Store build |

```bash
eas build --profile development --platform android
```

Builds on EAS do not read `.env`. Give them the backend address with an EAS environment variable
(`eas env:create`, name `EXPO_PUBLIC_API_URL`). Only `development` and `preview` builds may use a plain-http address; the
`production` build refuses cleartext traffic.

## Sign-in, sign-up and the account

- Patients and doctors can sign up in the app; administrators cannot (and use the website). Sign-up and its checks mirror
  the website (`src/features/auth/validation.ts`, `pmdc.ts`); the server checks again.
- Forgot password: a 6-digit code by e-mail, then a new password. The first step answers the same for any address.
- The confirmation e-mail's link can open `noramedlink://verify-email?token=...` (see `docs/mobile-plan.md`, notes from
  phase 3, for why a normal web link opens the browser until phase 11).
- Optional fingerprint or face unlock (Account tab), asked at start and after two minutes in the background.
- Try the deep link on a device with `npx uri-scheme open "noramedlink://verify-email?token=TEST" --android`.

## Health screens (patient)

Home (allergies, latest readings, BMI, today's medicines) and the Health tab: health record, weight/height/BMI, blood
pressure and sugar with charts, medicines and reminders, and "My details". Reminders ring on the phone with generic
lock-screen text; see `docs/mobile-plan.md` (notes from phase 4) for how they relate to the server.

## Reports (patient)

The Reports tab lists reports with search, department and status filters. Upload takes a photo, a gallery picture or a
file. A report opens to its alerts, summary, the explanation in simple words (with a box to ask questions), the original
file, the text (which can be corrected) and rename or delete. See `docs/mobile-plan.md`, notes from phase 5.

## Doctors, appointments and payments (patient)

The Doctors tab: a directory with server-side filters, a doctor's page with ratings and reviews, booking (type of visit, day
and time in clinic time, reason, optional one-time code to share the record), My appointments (join an online visit, move,
cancel, rate, pay) and Payments with receipts. Payment happens on Stripe's page in the browser (test mode). See
`docs/mobile-plan.md`, notes from phase 6.

## Symptom checker and home visits (patient)

Also in the Doctors tab. The symptom checker names the kind of doctor to see first, or shows only the 1122 notice for a red
flag. A home visit request asks the safety questions first (a "yes" saves nothing and shows only the 1122 notice), then the
place (phone location while in use, or typed coordinates), then matches a doctor or lets the patient choose one, and the
visit page follows it live until it is closed. See `docs/mobile-plan.md`, notes from phase 7.

## Doctor app

A doctor signs in to four tabs: Today (appointments, completed, no-show, cancel, the meeting link), Patients (open a record
with the patient's one-time code, read it, write a prescription with the medication check), Visits (home-visit offers and
visits, settings) and Account (with the weekly hours). The record closes when the code's time ends. See
`docs/mobile-plan.md`, notes from phase 8.

## Notifications

The bell on Home, Today and Account opens the list (read, read all, remove, filter) and a card to switch push notifications
on or off for the phone. A push says only that something happened; tapping it opens the right screen. Push needs a
development build linked to the Expo project (`eas init`) and `PUSH_ENABLED=1` on the server; see `docs/mobile-plan.md`,
notes from phase 9.

## Release

`npm run preflight` says what a store build still needs. The steps and commands are in `docs/mobile-release.md`; the store
texts in `docs/mobile-store-listing.md`; the user guide in `docs/mobile-user-guide.md`; the demo script in
`docs/mobile-demo-script.md`.

## Security, speed and accessibility

Reviewed in phase 10: `docs/mobile-hardening.md` lists what was checked, what was changed and the measured numbers. Short
version: https only in production, safe links only, no screenshots of health screens, nothing in the device log, an offline
copy of the patient's own record that is deleted on sign-out.

## Rules that carry over from the website

Every medical feature is advisory and never a diagnosis; the medicine check never reads family history; red-flag
symptoms show the 1122 notice and nothing to book. See `../AGENTS.md`.
