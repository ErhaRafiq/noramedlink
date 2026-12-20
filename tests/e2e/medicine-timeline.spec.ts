import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.87" } });

test.describe("today's medicines and vitals tiles", () => {
  test("an empty day shows the sleepy mascot and an honest message", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient#medications");
    await page.getByRole("button", { name: /Medications|Today's medicines/ }).first().click().catch(() => {});
    await expect(page.getByText("Nothing due today")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Add a reminder" })).toBeVisible();
  });

  test("a dose is taken with one tap, moves to Done, and the ring and streak follow", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    const made = await page.request.post("/api/backend/patient/medications", { data: { medicineName: "Phase0 Fun Testamol", dosage: "1 tablet", startDate: "2026-01-01" } });
    expect(made.status()).toBe(201);
    const medicationId = (await made.json()).id;
    for (const minutes of [-5, 90]) {
      const at = new Date(Date.now() + minutes * 60_000).toISOString();
      const r = await page.request.post("/api/backend/patient/medicine-reminders", { data: { medicationId, reminderTime: at, frequency: "Once daily" } });
      expect(r.status()).toBe(201);
    }
    await page.goto("/dashboard/patient#medications");
    await page.getByRole("button", { name: /Medications|Today's medicines/ }).first().click().catch(() => {});
    await expect(page.getByRole("img", { name: "0 of 2 doses taken today" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Running late")).toBeVisible(); // soft amber wording, not "Missed"
    await expect(page.getByText("Start a streak: take every dose today")).toBeVisible();

    await page.getByRole("button", { name: "Mark Phase0 Fun Testamol as taken" }).first().click();
    await expect(page.getByRole("img", { name: "1 of 2 doses taken today" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: /^Done/ })).toBeVisible();

    const skip = page.getByRole("button", { name: "Skip Phase0 Fun Testamol" });
    await expect(skip).toHaveCount(1); // the taken card has finished sliding away
    await skip.click();
    await expect(page.getByText("All done for today!")).toBeVisible({ timeout: 30_000 });
  });

  test("@mobile today's medicines fit a 390px phone", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient#medications");
    await expectNoHorizontalScroll(page);
  });

  test("the vitals page shows one tile per tracker and opens each", async ({ page }) => {
    await signInAs(page, fixtures().users.vitalsPatient);
    await page.goto("/dashboard/patient/vitals");
    const tabs = page.getByRole("tablist", { name: "Choose a tracker" });
    await expect(tabs.getByRole("tab", { name: /Blood pressure/ })).toBeVisible({ timeout: 30_000 });
    await expect(tabs.getByRole("tab", { name: /Blood sugar/ })).toBeVisible();
    await expect(tabs.getByRole("tab", { name: /Weight/ })).toBeVisible();
    await tabs.getByRole("tab", { name: /Blood sugar/ }).click();
    await expect(tabs.getByRole("tab", { name: /Blood sugar/ })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", { name: "Add reading" })).toBeVisible();
  });

  test("the tap effects are off for sound and vibration until switched on", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    const card = page.getByRole("region", { name: "Tap effects" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByLabel(/Tap sound/)).not.toBeChecked();
    await expect(card.getByLabel(/Vibration/)).not.toBeChecked();
    await card.getByLabel(/Vibration/).check();
    await page.reload();
    await expect(page.getByRole("region", { name: "Tap effects" }).getByLabel(/Vibration/)).toBeChecked({ timeout: 30_000 });
    await page.getByRole("region", { name: "Tap effects" }).getByLabel(/Vibration/).uncheck();
  });

  test("@mobile the vitals tiles fit a 390px phone", async ({ page }) => {
    await signInAs(page, fixtures().users.vitalsPatientPhone);
    await page.goto("/dashboard/patient/vitals");
    await expect(page.getByRole("tablist", { name: "Choose a tracker" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
