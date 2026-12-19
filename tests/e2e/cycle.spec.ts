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
    const links = page.getByRole("link", { name: /Cycle tracking/ });
    await expect(links.first()).toBeVisible({ timeout: 30_000 });
    // The tile on Vitals and the sidebar / phone-menu link both lead to the page.
    await expect(page.getByRole("navigation", { name: "Dashboard sections" }).getByRole("link", { name: "Cycle tracking" }).first()).toBeAttached();
    await links.first().click();
    await expect(page).toHaveURL(/\/dashboard\/patient\/cycle/);

    // Three set-up cards; the lengths are checked before the server is asked.
    await expect(page.getByRole("heading", { name: "Set up cycle tracking" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByLabel("Usual cycle length (days)").fill("10");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Start tracking" }).click();
    await expect(page.getByText("Usual cycle length must be between 15 and 90 days.")).toBeVisible();
    await page.getByLabel("Usual cycle length (days)").fill("28");
    await page.getByLabel("Usual period length (days)").fill("5");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("radio", { name: /Understand my fertile window/ }).click();
    await page.getByRole("button", { name: "Start tracking" }).click();

    // Nothing is invented: no period yet means an honest prompt and no prediction.
    await expect(page.getByText("Log your last period to begin")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("No periods logged yet", { exact: false })).toBeVisible();

    // One tap logs a period, and Undo takes it back.
    await page.getByRole("button", { name: "Log period" }).click();
    await expect(page.getByText("Period · day 1").first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Log your last period to begin")).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Log period" }).click();
    await expect(page.getByText("Period · day 1").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Next period", { exact: true })).toBeVisible();
    await expect(page.getByText(/cannot be used to prevent or plan a pregnancy/)).toBeVisible();

    // Daily log bottom sheet
    await page.getByRole("button", { name: "Log how you feel today" }).click();
    const sheet = page.getByRole("dialog", { name: "Daily log" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Heavy" }).click();
    await sheet.getByRole("button", { name: "Cramps" }).click();
    await sheet.getByRole("button", { name: "Creamy" }).click();
    await sheet.getByLabel("Basal body temperature (°C, optional)").fill("43");
    await sheet.getByRole("button", { name: "Save log" }).click();
    await expect(sheet.getByText("Temperature must be between 34 and 42 °C.")).toBeVisible();
    await sheet.getByLabel("Basal body temperature (°C, optional)").fill("36.7");
    await sheet.getByRole("button", { name: "Save log" }).click();
    await expect(sheet).toBeHidden({ timeout: 20_000 });
    await expect(page.getByRole("status").getByText("Saved")).toBeVisible();

    await page.getByRole("button", { name: "Period ended?" }).click();
    // It started and ended today, so the home screen offers "Log period" again.
    await expect(page.getByRole("button", { name: "Log period" })).toBeVisible({ timeout: 20_000 });
    await expectNoHorizontalScroll(page);

    // Calendar and insights tabs
    await page.getByRole("button", { name: "Calendar" }).click();
    await expect(page.getByRole("list", { name: "Calendar key" })).toBeVisible();
    await page.getByRole("button", { name: "Insights" }).click();
    await expect(page.getByRole("heading", { name: "Your averages" })).toBeVisible();
    await expect(page.getByText(/Estimates only/)).toBeVisible();

    // More: dark mode only changes this section; sharing is off until she switches it on.
    await page.getByRole("button", { name: "More" }).click();
    await expect(page.getByText("1 day", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: /Dark mode for cycle tracking/ }).check();
    await expect(page.locator('[data-cycle-theme="dark"]')).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Share a summary with doctors/ })).not.toBeChecked();

    // Discreet mode swaps the word on the dashboard tile.
    await page.getByRole("checkbox", { name: /Discreet mode/ }).click();
    await expect(page.getByRole("checkbox", { name: /Discreet mode/ })).toBeChecked({ timeout: 20_000 });
    await page.goto("/dashboard/patient#cycle-tracking");
    await expect(page.getByRole("link", { name: /Wellness log/ }).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("link", { name: /Wellness log/ }).first().click();

    // Erase everything.
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: "Delete all cycle data" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete everything" }).click();
    await expect(page.getByRole("heading", { name: "Set up cycle tracking" })).toBeVisible({ timeout: 20_000 });
  });

  test("@mobile the cycle pages fit a 390px phone, before and after set-up", async ({ page }) => {
    await signInAs(page, fixtures().users.cycleWomanPhone);
    await page.goto("/dashboard/patient/cycle");
    await expect(page.getByRole("heading", { name: "Set up cycle tracking" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Start tracking" }).click();
    await page.getByRole("button", { name: "Log period" }).click();
    await expect(page.getByText("Period · day 1").first()).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    for (const tab of ["Calendar", "Insights", "More"]) {
      await page.getByRole("button", { name: tab, exact: true }).click();
      await expect(page.getByRole("button", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
      await expectNoHorizontalScroll(page);
    }
    await expect(page.getByRole("button", { name: "Delete all cycle data" })).toBeVisible();
    await page.getByRole("button", { name: "Home" }).click();
    await page.getByRole("button", { name: "Log how you feel today" }).click();
    await expect(page.getByRole("dialog", { name: "Daily log" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
