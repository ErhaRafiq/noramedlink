# Releasing the phone app

What is ready, what only the account owner can do, and the exact commands, in order. Nothing here has been run for you:
building needs a signed-in Expo account, which the project does not hold.

Check where you stand at any time: `cd mobile && npm run preflight`. It reads the production configuration like a build
would and marks each item READY, NEEDS YOU or FAILS. Today it reports 9 of 14 ready; the other five are the steps below.

## What is already done

App name, owner (`irhaakhawajas-team`), identifiers (`com.noramedlink.app`, plus `.preview` and `.development` for test builds
so they sit next to the real one), icon, splash, permission texts, https-only production, no cloud backup, blocked unused
permissions, three build profiles in `eas.json` (development client, preview APK, production), update channels `preview`
and `production`, the privacy policy page (website `/privacy`), and the store texts (`docs/mobile-store-listing.md`).

## Steps for you

1. **Host the backend over https.** The app refuses `http://` in a production build. `render.yaml` already describes the
   `nora-api` service; use the https address Render gives it. Set `PUSH_ENABLED=1` there when you want push (optional
   `EXPO_ACCESS_TOKEN`). Run the demo seed against that database if the committee will sign in with demo accounts
   (`docs/demo-script.md`).
2. **Sign in and link the project.**
   ```
   cd mobile
   npx eas-cli login
   npx eas-cli init            # links this folder to irhaakhawajas-team/nora-medlink and prints a project id
   ```
3. **Give the builds their settings** as EAS environment variables (they are read at build time), for each of the
   `development`, `preview` and `production` environments:
   ```
   npx eas-cli env:create --name EAS_PROJECT_ID --value <the id from eas init> --environment production --visibility plaintext
   npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://<your nora-api address> --environment production --visibility plaintext
   ```
   Repeat with `--environment preview`. For `development` the address may be your laptop (`http://192.168.x.x:8000`).
4. **Android push (optional but the plan's Phase 9 needs it).** In the Firebase console create a project, add an Android app
   with the package id of the build (`com.noramedlink.app.preview` for the preview build, `com.noramedlink.app` for production),
   download `google-services.json`, and add it to EAS as a file variable named `GOOGLE_SERVICES_JSON`
   (`npx eas-cli env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json ...`). Then run
   `npx eas-cli credentials` and upload the FCM V1 service-account key when asked.
5. **Run `npm run preflight` again** with the same values in your shell (`EAS_PROJECT_ID`, `EXPO_PUBLIC_API_URL`,
   `PRIVACY_POLICY_URL=https://<your site>/privacy`, `FCM_CONFIGURED=1`). Fix anything that says FAILS.
6. **Build the committee's Android app.**
   ```
   npx eas-cli build --platform android --profile preview
   ```
   It gives a link and a QR code; open it on the phone and install the APK (allow installs from the browser once). Run the
   demo script (`docs/mobile-demo-script.md`) on that phone. This is also where the two measurements still owed are taken:
   start-up time to the sign-in screen, and a TalkBack walk through the main screens.
7. **JavaScript-only fixes later** go out without a new build: `npx eas-cli update --channel preview --message "what changed"`.
   An update reaches only builds with the same app version (`runtimeVersion` follows `version`), so raise `version` whenever
   native code or a native package changes.
8. **Stores (only if you publish).** `npx eas-cli build --platform android --profile production` makes the bundle for Google
   Play (`eas submit` uploads it). iOS needs an Apple Developer account (99 USD a year) and `--platform ios`; the project
   cannot test iOS without it.

## Before a public store release (not needed for the committee's APK)

- **Account deletion.** Apple (guideline 5.1.1(v)) and Google Play both require an app that lets people create an account to
  let them delete it from inside the app, and Play asks for a web address for deletion requests. The prototype has no
  deletion: the privacy policy says to ask the team. This needs a small backend feature (delete the user and their rows,
  with a confirmation and the audit trail kept) and an Account screen button. It was not built because it deletes data,
  which the project's rules say to ask about first.
- **A support e-mail address** for both store forms and the policy.
- **Review account.** Reviewers need a way in: a demo patient and doctor on the hosted backend, with the note that the data is
  demonstration data (`docs/mobile-store-listing.md`).
- **Health-app declarations.** Google Play's health-apps form and the Data safety answers, Apple's privacy labels and
  medical-app disclosure. The answers are written in `docs/mobile-store-listing.md`; check them against the final build.
- **Real Stripe keys are not used.** Payments are in test mode; say so in the listing or switch it off for a public release.
- Rotate or remove the demo admin password after the evaluation (`docs/claude-code-brief.md`, item 16).

## Evaluation APK against the live server (no store, no Firebase)

The `preview` profile in `mobile/eas.json` already points at the hosted API (`https://api.77.216.194.65.sslip.io`), so
nothing has to be set for the address. From the `mobile` folder:

```
npx eas-cli login                 # type your Expo account's login yourself
npx eas-cli init                  # links irhaakhawajas-team/nora-medlink, prints the project id
$env:EAS_PROJECT_ID = "<the id it printed>"      # PowerShell, this window only
npx eas-cli env:create --name EAS_PROJECT_ID --value <the id> --environment preview --visibility plaintext
npx eas-cli build --platform android --profile preview
```

Say yes when it offers to create an Android keystore. The build runs on Expo's servers (usually 10 to 30 minutes); it
ends with a link and a QR code for the `.apk`. Open the link on the phone, download the file and allow "install unknown
apps" for the browser. Push notifications stay off (no Firebase), everything else works.
