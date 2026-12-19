import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("cycle tracking", () => {
  test("a patient with no sex recorded sees no tile and is told it is not available", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient#vitals");
    await expect(page.getByRole("heading", { name: "Weight and height" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: /Cycle tracking/ })).toHaveCount(0);

    await page.goto("/dashboard/patient/cycle");
    await expect(page.getByText("Cycle tracking is only available for female patients.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Start tracking" })).toHaveCount(0);
  });

  test("a female patient sets up, logs a period and a day, and can erase everything", async ({ page }) => {
    await signInAs(page, fixtures().users.cycleWoman);

    // The tile appears on her dashboard and leads to the page.
    await page.goto("/dashboard/patient#cycle-tracking");
    await page.getByRole("link", { name: /Cycle tracking/ }).click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/dashboard\/patient\/cycle/);

    // Set-up checks the two lengths before asking the server.
    await expect(page.getByRole("heading", { name: "Set up cycle tracking" })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("Usual cycle length (days)").fill("10");
    await page.getByRole("button", { name: "Start tracking" }).click();
    await expect(page.getByText("Usual cycle length must be between 15 and 90 days.")).toBeVisible();
    await page.getByLabel("Usual cycle length (days)").fill("28");
    await page.getByLabel("Usual period length (days)").fill("5");
    await page.getByRole("button", { name: "Start tracking" }).click();

    // Nothing is invented: no period yet means an honest prompt and no prediction.
    await expect(page.getByText("Log your last period", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("No periods logged yet")).toBeVisible();

    await page.getByRole("button", { name: "My period started today" }).click();
    await expect(page.getByRole("heading", { name: "Period · day 1" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Next period")).toBeVisible();
    await expect(page.getByText(/cannot be used to prevent or plan a pregnancy/)).toBeVisible();

    // Daily log
    const log = page.getByRole("heading", { name: /Daily log|^\d/ }).first();
    await expect(log).toBeVisible();
    await page.getByRole("button", { name: "Heavy" }).click();
    await page.getByRole("button", { name: "Cramps" }).click();
    await page.getByLabel("Temperature (°C, optional)").fill("43");
    await page.getByRole("button", { name: "Save log" }).click();
    await expect(page.getByText("Temperature must be between 34 and 42 °C.")).toBeVisible();
    await page.getByLabel("Temperature (°C, optional)").fill("36.7");
    await page.getByRole("button", { name: "Save log" }).click();
    await expect(page.getByText("Saved.")).toBeVisible({ timeout: 20_000 });

    await page.getByRole("button", { name: "My period ended today" }).click();
    // It started and ended today, so today is still a period day; the history shows it as closed after 1 day.
    await expect(page.getByRole("button", { name: "My period ended today" })).toBeDisabled({ timeout: 20_000 });
    await expect(page.getByText("1 day", { exact: true })).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Sharing with doctors is off until she switches it on.
    const share = page.getByRole("checkbox", { name: /Share a summary with doctors/ });
    await expect(share).not.toBeChecked();

    // Erase everything.
    await page.getByRole("button", { name: "Delete all cycle data" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete everything" }).click();
    await expect(page.getByRole("heading", { name: "Set up cycle tracking" })).toBeVisible({ timeout: 20_000 });
  });

  test("@mobile the cycle page fits a 390px phone, before and after set-up", async ({ page }) => {
    await signInAs(page, fixtures().users.cycleWomanPhone);
    await page.goto("/dashboard/patient/cycle");
    await expect(page.getByRole("heading", { name: "Set up cycle tracking" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Start tracking" }).click();
    await page.getByRole("button", { name: "My period started today" }).click();
    await expect(page.getByRole("heading", { name: "Period · day 1" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Delete all cycle data" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
