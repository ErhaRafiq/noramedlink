/**
 * Rules about the app's own source that must keep holding. They read the files, so a change that breaks one fails here
 * with the file named, rather than being found later in a review.
 */
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname);
const files: string[] = [];
(function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|tsx)$/.test(name)) files.push(path);
  }
})(ROOT);

const app = files.filter((f) => !/\.test\.tsx?$/.test(f) && !/test-(utils|backend)|test-helpers|live-support/.test(f));
const read = (f: string) => readFileSync(f, "utf8");
/** Comments may talk about what the code must never do; only code counts. */
const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
const name = (f: string) => relative(ROOT, f).replaceAll("\\", "/");

describe("what the app may do", () => {
  it("writes to the console only through log.ts", () => {
    const offenders = app.filter((f) => name(f) !== "lib/log.ts" && /console\./.test(stripComments(read(f))));
    expect(offenders.map(name)).toEqual([]);
  });

  it("opens an outside link only through the safe helpers or a fixed address", () => {
    const allowed =
      /Linking\.openURL\((link|`tel:\$\{EMERGENCY_NUMBER\}`|`https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=\$\{p\.latitude\},\$\{p\.longitude\}`)\)/;
    const offenders: string[] = [];
    for (const f of app) {
      if (name(f) === "lib/safe-url.ts") continue;
      for (const line of read(f).split("\n")) {
        if (line.includes("Linking.openURL(") && !allowed.test(line.trim().replace(/^void /, "")))
          offenders.push(`${name(f)}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("opens a browser page only after checking the address", () => {
    const offenders = app.filter((f) => read(f).includes("openBrowserAsync(") && !read(f).includes("isSafeWebUrl("));
    expect(offenders.map(name)).toEqual([]);
  });

  it("keeps the sign-in tokens in the phone's secure storage, for this device only", () => {
    const store = read(join(ROOT, "lib/api/secure-token-store.ts"));
    expect(store).toContain("WHEN_UNLOCKED_THIS_DEVICE_ONLY");
    const plain = app.filter(
      (f) => /AsyncStorage|localStorage|MMKV/.test(stripComments(read(f))) && !/cache-store/.test(f),
    );
    expect(plain.map(name)).toEqual([]);
  });

  it("blocks screenshots on every screen that shows health or contact details", () => {
    const sensitive = [
      "features/doctor/screens/PatientRecordScreen.tsx",
      "features/doctor/screens/PrescribeScreen.tsx",
      "features/doctor/screens/PatientsScreen.tsx",
      "features/doctor/screens/TodayScreen.tsx",
      "features/health/screens/HomeScreen.tsx",
      "features/health/screens/RecordScreen.tsx",
      "features/health/screens/BodyScreen.tsx",
      "features/health/screens/VitalsScreen.tsx",
      "features/health/screens/MedicinesScreen.tsx",
      "features/health/screens/ProfileScreen.tsx",
      "features/health/screens/ShareRecordScreen.tsx",
      "features/health/screens/PrescriptionsScreen.tsx",
      "features/reports/screens/ReportDetailScreen.tsx",
      "features/reports/screens/ReportsScreen.tsx",
      "features/visits/screens/HomeVisitsScreen.tsx",
      "features/visits/screens/VisitScreen.tsx",
      "features/visits/screens/RequestScreen.tsx",
      "features/notifications/NotificationsScreen.tsx",
    ];
    const missing = sensitive.filter((f) => !/<Screen\s+sensitive/.test(read(join(ROOT, f))));
    expect(missing).toEqual([]);
  });

  it("never sends a stored token anywhere but the API client", () => {
    const offenders = app.filter((f) => !f.endsWith("client.ts") && /Authorization/.test(read(f)));
    expect(offenders.map(name)).toEqual([]);
  });
});
