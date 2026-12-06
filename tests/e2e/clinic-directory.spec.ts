import { expect, test, type Page } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { signInAs } from "./support/session";

// Real Islamabad listings are imported by scripts/import_clinic_directory.py; this place is in the middle of the city.
const ISLAMABAD = { latitude: 33.7215, longitude: 73.0433, accuracy: 80 };

async function answerAllNo(page: Page) {
  const no = page.getByRole("radio", { name: "No", exact: true });
  const count = await no.count();
  for (let i = 0; i < count; i += 1) await no.nth(i).check();
}

async function reachDoctorChoices(page: Page, reason = "mild fever and a cold for two days") {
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

test.describe("real clinics near the patient (unverified, not on Nora)", () => {
  test("after the safety questions pass, a separate list shows nearest first with a filter, and no way to send a request", async ({ page }) => {
    await reachDoctorChoices(page);
    const section = page.getByRole("region", { name: /Real clinics & doctors near you/ });
    await expect(section).toBeVisible({ timeout: 30_000 });
    await expect(section.getByText("(unverified, not on Nora, call them directly)")).toBeVisible();

    const cards = section.getByRole("listitem");
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeLessThanOrEqual(20);
    await expect(cards.first().getByText("Unverified · not on Nora")).toBeVisible();
    await expect(cards.first().getByText(/straight-line distance/)).toBeVisible();
    await expect(cards.first().getByText(/Google rating \d\.\d \(\d[\d,]* reviews?\)|No Google rating/)).toBeVisible();
    await expect(cards.first().getByRole("link", { name: "Open in Google Maps" })).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=33\.\d+,7\d\.\d+$/);
    await expect(cards.first().getByRole("link", { name: "Open in Google Maps" })).toHaveAttribute("rel", /noopener/);

    // The distances run nearest first.
    const distances = (await section.getByText(/about [\d.]+ km|less than 0\.1 km/).allTextContents()).map((t) =>
      t.includes("less than") ? 0 : Number(/about ([\d.]+) km/.exec(t)?.[1]),
    );
    expect(distances).toEqual([...distances].sort((a, b) => a - b));

    // Never a PMDC badge or a button that sends a request, inside this list.
    await expect(section.getByText(/PMDC/i)).toHaveCount(0);
    await expect(section.getByRole("button", { name: /request|send|choose|book/i })).toHaveCount(0);
    await expect(section.getByText("Source: Google Maps listing (unverified), collected 6 December 2026.")).toBeVisible();

    // The filter keeps one group and the chip says which is on.
    const chips = section.getByRole("group", { name: "Filter by specialty" }).getByRole("button");
    await expect(chips.first()).toHaveAttribute("aria-pressed", "true");
    await chips.nth(1).click();
    await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "true");
    const label = (await chips.nth(1).textContent())!.replace(/\s*\(\d+\)$/, "");
    await expect(section.getByRole("listitem").first().getByText(label, { exact: true })).toBeVisible();
    for (const card of await section.getByRole("listitem").all()) await expect(card.getByText(label, { exact: true })).toBeVisible();
  });

  test("a warning sign in the reason shows only the 1122 notice, with no clinic list", async ({ page }) => {
    await page.context().grantPermissions(["geolocation"]);
    await page.context().setGeolocation(ISLAMABAD);
    await signInAs(page, fixtures().users.patientHomeA);
    await page.goto("/emergency");
    await expect(page.getByLabel("What is the problem?")).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("What is the problem?").fill("I have chest pain since morning");
    await answerAllNo(page);
    await page.getByRole("button", { name: "Use my current location" }).click();
    await expect(page.getByText(/accurate to about/)).toBeVisible();
    await page.getByLabel("Phone number").fill("0300 1234567");
    await page.getByLabel("Your address in words").fill("House 12, Street 4, F-7, Islamabad");
    await page.getByRole("radio", { name: /I will choose a doctor/ }).check();
    await page.getByRole("button", { name: "Find doctors near me" }).click();
    await expect(page.getByText(/1122/).first()).toBeVisible();
    await expect(page.getByText(/Real clinics & doctors near you/)).toHaveCount(0);
  });

  test("the home-visit page without a search does not show the list", async ({ page }) => {
    await signInAs(page, fixtures().users.patientHomeA);
    await page.goto("/emergency");
    await expect(page.getByLabel("What is the problem?")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Real clinics & doctors near you/)).toHaveCount(0);
  });
});
