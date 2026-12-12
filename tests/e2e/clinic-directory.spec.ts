import { expect, test, type Page } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { signInAs } from "./support/session";

// Real Islamabad listings are imported by scripts/import_clinic_directory.py; this place is in the middle of the city.
const ISLAMABAD = { latitude: 33.7215, longitude: 73.0433, accuracy: 80 };
const NOT_CONNECTED = "Not available: not connected with Nora MedLink yet";
const AVAILABLE = "Available on Nora MedLink";
const UNAVAILABLE = "Not available yet (not connected with Nora MedLink)";
const DEMO = "Demo doctors (test accounts)";

const doctor = (id: number, name: string, demo: boolean) => ({
  doctor_id: id,
  name,
  specialty: "General Physician",
  hospital: null,
  distance: "straight-line distance, about 2 km",
  availability: "now",
  consultation_fee: null,
  home_visit_fee: 2500,
  gender: null,
  pmdc_verified: !demo ? false : true,
  is_demo: demo,
});

async function answerAllNo(page: Page) {
  const no = page.getByRole("radio", { name: "No", exact: true });
  const count = await no.count();
  for (let i = 0; i < count; i += 1) await no.nth(i).check();
}

async function fillAndSearch(page: Page, reason = "mild fever and a cold for two days") {
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation(ISLAMABAD);
  await signInAs(page, fixtures().users.patientHomeA);
  await page.goto("/emergency");
  await expect(page.getByLabel("What is the problem?")).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("What is the problem?").fill(reason);
  await answerAllNo(page);
  await page.getByRole("button", { name: "Use my current location" }).click();
  await expect(page.getByText(/accurate to about/)).toBeVisible();
  await page.getByLabel("Phone number").fill("0300 1234567");
  await page.getByLabel("Your address in words").fill("House 12, Street 4, F-7, Islamabad");
  await page.getByRole("radio", { name: /I will choose a doctor/ }).check();
  await page.getByRole("button", { name: "Find doctors near me" }).click();
}

/** The doctor search answers with one registered doctor and one demo doctor, whatever the database holds. */
async function mockSearch(page: Page, doctors = [doctor(901, "Dr Real Example", false), doctor(902, "Dr Demo Example", true)]) {
  await page.route("**/api/backend/home-visits/doctors/search", (route) =>
    route.fulfill({ json: { outcome: "doctors", message: "", red_flags: [], visit: null, doctors, specialty: null } }),
  );
}

test.describe("one doctor choice with three sections (real listings are never sent a request)", () => {
  test("the sections come in order: available, not available yet, demo", async ({ page }) => {
    await mockSearch(page);
    await fillAndSearch(page);
    const choice = page.getByRole("region", { name: "Doctors near you" });
    await expect(choice.getByRole("heading", { name: UNAVAILABLE })).toBeVisible({ timeout: 30_000 });
    expect(await choice.getByRole("heading", { level: 3 }).allTextContents()).toEqual([AVAILABLE, UNAVAILABLE, DEMO]);

    // Each section's own content sits under its own heading, in that order down the page.
    // Measured in one browser call, as page positions: separate boundingBox() calls are relative to the viewport,
    // which can scroll between them while the clinic list renders.
    const tops = await choice
      .getByRole("heading", { level: 3 })
      .evaluateAll((headings) => headings.map((h) => h.getBoundingClientRect().top + window.scrollY));
    expect(tops).toHaveLength(3);
    expect(tops[0]).toBeLessThan(tops[1]);
    expect(tops[1]).toBeLessThan(tops[2]);
  });

  test("section a: a registered doctor has the working Send request button; demo doctors are labelled at the bottom", async ({ page }) => {
    await mockSearch(page);
    await fillAndSearch(page);
    const available = page.getByRole("region", { name: AVAILABLE });
    await expect(available.getByText("Dr Real Example")).toBeVisible({ timeout: 30_000 });
    await expect(available.getByRole("button", { name: "Send the request to Dr Real Example" })).toBeEnabled();
    await expect(available.getByText("Dr Demo Example")).toHaveCount(0);

    const demo = page.getByRole("region", { name: DEMO });
    await expect(demo.getByText("Dr Demo Example")).toBeVisible();
    await expect(demo.getByText("demo", { exact: false }).first()).toBeVisible();
    await expect(demo.getByText("Dr Real Example")).toHaveCount(0);
  });

  test("section b: each listing has a disabled button that sends nothing, Call and Open in Google Maps, never a PMDC badge", async ({ page }) => {
    await mockSearch(page);
    const calls: string[] = [];
    page.on("request", (request) => {
      if (/\/home-visits\/(requests|doctors\/search)/.test(request.url()) && request.method() === "POST") calls.push(request.url());
    });
    await fillAndSearch(page);
    const section = page.getByRole("region", { name: UNAVAILABLE });
    await expect(section).toBeVisible({ timeout: 30_000 });
    const cards = section.getByRole("listitem");
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeLessThanOrEqual(20);

    const first = cards.first();
    const button = first.getByRole("button", { name: NOT_CONNECTED });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(first.getByText("Unverified · not on Nora")).toBeVisible();
    await expect(first.getByText(/Google rating \d\.\d \(\d[\d,]* reviews?\)|No Google rating/)).toBeVisible();
    await expect(first.getByText(/straight-line distance/)).toBeVisible();
    await expect(first.getByRole("link", { name: "Open in Google Maps" })).toHaveAttribute(
      "href",
      /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=\d+\.\d+,\d+\.\d+$/,
    );
    await expect(first.getByRole("link", { name: /^Call / }).or(first.getByText("No phone listed"))).toBeVisible();

    // Greyed out (not the colour of the working button) and clicking does nothing: no request leaves the page.
    expect(await button.evaluate((el) => getComputedStyle(el).opacity)).not.toBe("1");
    const before = calls.length;
    await button.click({ force: true });
    await page.waitForTimeout(500);
    expect(calls.length).toBe(before);

    // Every listing has the same disabled button, and none has a request or choose button.
    expect(await section.getByRole("button", { name: NOT_CONNECTED }).count()).toBe(await cards.count());
    for (const b of await section.getByRole("button", { name: NOT_CONNECTED }).all()) await expect(b).toBeDisabled();
    await expect(section.getByRole("button", { name: /^Send|request|choose|book/i })).toHaveCount(0);
    await expect(section.getByText(/PMDC/i)).toHaveCount(0);
    await expect(section.getByText("Source: Google Maps listing (unverified), collected 6 December 2026.")).toBeVisible();
  });

  test("section b: nearest first and a specialty filter", async ({ page }) => {
    await mockSearch(page);
    await fillAndSearch(page);
    const section = page.getByRole("region", { name: UNAVAILABLE });
    await expect(section.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });

    const distances = (await section.getByText(/about [\d.]+ km|less than 0\.1 km/).allTextContents()).map((t) =>
      t.includes("less than") ? 0 : Number(/about ([\d.]+) km/.exec(t)?.[1]),
    );
    expect(distances).toEqual([...distances].sort((a, b) => a - b));

    const chips = section.getByRole("group", { name: "Filter by specialty" }).getByRole("button");
    await expect(chips.first()).toHaveAttribute("aria-pressed", "true");
    await chips.nth(1).click();
    await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "true");
    const label = (await chips.nth(1).textContent())!.replace(/\s*\(\d+\)$/, "");
    for (const card of await section.getByRole("listitem").all()) await expect(card.getByText(label, { exact: true })).toBeVisible();
  });

  test("'Are you a doctor?' asks first, then signs out and opens the doctor sign-up", async ({ page }) => {
    await mockSearch(page);
    await fillAndSearch(page);
    const section = page.getByRole("region", { name: UNAVAILABLE });
    await expect(section.getByText("Are you a doctor?")).toBeVisible({ timeout: 30_000 });
    const join = section.getByRole("button", { name: "Sign out and join as a doctor" });

    // Cancelling changes nothing: still on the page, still signed in.
    await join.click();
    const dialog = page.getByRole("dialog", { name: "Sign out to join as a doctor?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Anything you have typed in the request form will be lost/)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/emergency/);
    await expect(section).toBeVisible();

    // Confirming signs out and lands on the doctor sign-up (a signed-in person would have been sent to a dashboard).
    await join.click();
    await dialog.getByRole("button", { name: "Sign out and continue" }).click();
    await expect(page).toHaveURL(/\/signup\?role=doctor/, { timeout: 30_000 });
    await page.waitForTimeout(2000);
    await expect(page).toHaveURL(/\/signup\?role=doctor/);
    await page.goto("/emergency");
    await expect(page.getByText("Sign in to ask for a home visit")).toBeVisible({ timeout: 30_000 });
  });

  test("with no registered doctor nearby the sections after it still show", async ({ page }) => {
    await mockSearch(page, []);
    await fillAndSearch(page);
    await expect(page.getByText("No doctor near you can take a home visit right now")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: UNAVAILABLE })).toBeVisible();
    await expect(page.getByRole("heading", { name: DEMO })).toHaveCount(0);
  });

  test("a warning sign in the reason shows only the 1122 notice, with no doctor or clinic list", async ({ page }) => {
    await fillAndSearch(page, "I have chest pain since morning");
    await expect(page.getByText(/1122/).first()).toBeVisible();
    for (const name of [AVAILABLE, UNAVAILABLE, DEMO]) await expect(page.getByRole("heading", { name })).toHaveCount(0);
    await expect(page.getByRole("button", { name: NOT_CONNECTED })).toHaveCount(0);
  });

  test("the home-visit page without a search does not show any list", async ({ page }) => {
    await signInAs(page, fixtures().users.patientHomeA);
    await page.goto("/emergency");
    await expect(page.getByLabel("What is the problem?")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: UNAVAILABLE })).toHaveCount(0);
  });
});
