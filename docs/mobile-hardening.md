# Mobile app: security, performance and accessibility review (phase 10)

What was checked, what was changed, and what could not be checked without a phone. Numbers were measured on the
development machine; where a number needs a real phone it says so.

## 1. Security review

| Area | Finding | Result |
|---|---|---|
| Token storage | Access and refresh tokens are in the phone's secure storage (Keychain, Keystore), "when unlocked, this device only". Nothing is written to plain storage | Already right; a test (`src/security.test.ts`) fails if plain storage or another place appears |
| Logging | One `console.warn` (development only, no token or body). A release build writes nothing | The lint rule `no-console` now forbids the console except in `src/lib/log.ts`, and a test checks it |
| Server address | A production build could have been given an `http://` address and sent health data in the clear | **Fixed.** A production build refuses anything but `https://` (`src/config/env.ts`, `extra.variant`) |
| Cleartext traffic | Allowed only in non-production builds (Android flag, iOS local-network exception) | Already right; `src/app-config.test.ts` locks it |
| Links from outside | A doctor's meeting link, Stripe's page and the signed file link were opened without looking at them | **Fixed.** Only `https` web addresses without a user name are opened (`src/lib/safe-url.ts`); a phone number is reduced to digits before `tel:`. A test scans the source for any other `openURL` |
| Screenshots | Health and contact screens could be screenshotted or screen-recorded | **Fixed.** `<Screen sensitive>` blocks capture (and hides the screen in the Android app switcher) on 18 screens; a test lists them. A build made with `EXPO_PUBLIC_ALLOW_SCREENSHOTS=1` (for store screenshots) honours the opt-in only if it is not a production build |
| Backups | The app's saved data could go to the phone's cloud backup | **Fixed.** `android.allowBackup: false`; the offline copy is in the cache folder, which is not backed up |
| Permissions | Libraries can add permissions the app never uses | **Fixed.** Microphone, draw-over-other-apps and write-storage are blocked. Location is "while in use" only |
| Errors | An error could show a white screen or its text | **Fixed.** An error boundary shows a calm page without the error's text; every uncaught error goes to one sink (`src/lib/report-error.ts`) |
| Dependencies | `npm audit --omit=dev`: 20 moderate, all `minimatch` inside Expo's build tools (`@expo/fingerprint`) and the test tools, none in the app that ships | Not fixable without downgrading Expo to 52 (the only "fix" npm offers); left, noted |
| Certificate pinning | Not done. The app trusts the phone's certificate store and requires `https` | A decision, not an oversight: pinning needs a native library and breaks when the server's certificate is renewed. Revisit before a public release |
| Crash reporting service | None is built in: a service receives data from users' phones, which is the team's decision | `setErrorSink` is the one place to connect one |

## 2. Offline copy of the record

A patient can read their own record with no connection. Kept: profile, health record, weight and height, blood pressure and
sugar, medicines, prescriptions. **Never kept:** reports and their text, anything a doctor sees about patients, notifications,
appointments, payments. One file in the app's private cache folder, written only for a signed-in patient, deleted on sign-out
and when the session ends, ignored (and deleted) if it is someone else's, older than a day, damaged or of another version, and
only the kept kinds are read back whatever the file says. A locked app still needs its fingerprint or face. The phone's own
file encryption protects the file at rest. While offline the banner says the person sees what was last saved.

## 3. Performance

| Measure | Before | After |
|---|---|---|
| Assets in an export (fonts, images) | 11 MB, 71 files | **2.4 MB, 38 files** |
| JS bundle (Hermes bytecode) | Android 4.28 MB, iOS 3.94 MB | Android **3.95 MB**, iOS **3.61 MB** |
| Cause and fix | Importing from the icon package root bundled every icon font (3.6 MB); importing from the Inter package root bundled all 18 Inter files (6 MB) | Icons come from `@expo/vector-icons/Ionicons`; the three Inter weights are loaded one by one |
| 100 doctors on one screen | About 2,000 native views, one render of 52 ms in Node | Drawn **20 at a time** with "Show more", so about 400 views first |
| Earlier appointments (can be hundreds) | All drawn | 20 at a time |

Lists: notifications, appointments (server pages), reports and the directory are paged or capped; the directory is also
filtered on the server. Queries are cached for 30 seconds and a search keeps the last results on screen while it loads.
**Not measured:** start-up time and scroll smoothness on a phone. That needs a built app (phase 11): record the time from
tapping the icon to the sign-in or home screen on a mid-range Android phone and write it here.

## 4. Accessibility

| Check | How |
|---|---|
| Contrast | `src/constants/theme-contrast.test.ts` computes WCAG ratios for every text colour on every background in both themes (4.5:1), the primary button's text, and the edge of a field (3:1). It found and fixed: white text on the dark theme's blue button (3.7:1), the dark blue on the soft background (4.4:1), the field edge in both themes (1.5:1), and white text on the amber offline bar |
| Names for screen readers | `src/accessibility.test.tsx` opens 13 main screens and checks every button, radio, switch and link has an accessible name |
| Touch targets | Buttons and fields are at least 48 points; chips were 40 and are now 44 |
| Text size | Text and fields grow with the phone's text size up to 1.6 times, so a layout never breaks |
| Headings | Screen titles carry the heading role |
| Not checked | A real screen reader (TalkBack, VoiceOver) walk-through, and reading order on a phone |

## 5. Tests

Unit and component tests with a fake server (`npm test`); contract tests against the real backend (`npm run test:live`, needs
`LIVE_API_URL`); source-rule tests (`src/security.test.ts`, `src/app-config.test.ts`). Tests that drive a built app on a
phone (sign in, book, pay, push) are part of the device check in phase 11.
