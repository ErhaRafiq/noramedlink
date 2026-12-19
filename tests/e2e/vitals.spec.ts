import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("health tracker", () => {
  test("a patient logs blood pressure, sugar and weight, sees categories and warnings, and erases the data", async ({ page }) => {
    await signInAs(page, fixtures().users.vitalsPatient);

    // The dashboard tile leads to the tracker.
    await page.goto("/dashboard/patient#health-tracker");
    await page.getByRole("link", { name: /Health tracker/ }).click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/dashboard\/patient\/vitals/);
    await expect(page.getByText("No readings yet. Log your first one below.")).toBeVisible({ timeout: 30_000 });

    // Blood pressure: checked in the page before the server is asked.
    await page.getByLabel("Upper number (systolic)").fill("80");
    await page.getByLabel("Lower number (diastolic)").fill("90");
    await page.getByRole("button", { name: "Log now" }).click();
    await expect(page.getByText("The upper number must be higher than the lower number.")).toBeVisible();

    await page.getByLabel("Upper number (systolic)").fill("118");
    await page.getByLabel("Lower number (diastolic)").fill("76");
    await page.getByRole("button", { name: "Log now" }).click();
    await expect(page.getByText("118/76 mmHg").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Normal", { exact: true }).first()).toBeVisible();

    // Two high readings in a row: advice, not an alarm. A crisis reading: urgent, on its own.
    for (const [top, bottom] of [["150", "95"], ["146", "92"]]) {
      await page.getByLabel("Upper number (systolic)").fill(top);
      await page.getByLabel("Lower number (diastolic)").fill(bottom);
      await page.getByRole("button", { name: "Log now" }).click();
      await expect(page.getByText(`${top}/${bottom} mmHg`).first()).toBeVisible({ timeout: 20_000 });
    }
    await expect(page.getByText("Your last two readings were high")).toBeVisible();
    await page.getByLabel("Upper number (systolic)").fill("190");
    await page.getByLabel("Lower number (diastolic)").fill("125");
    await page.getByRole("button", { name: "Log now" }).click();
    await expect(page.getByText(/seek medical care now/i).first()).toBeVisible({ timeout: 20_000 });

    // The chart range buttons and the statistics.
    await page.getByRole("button", { name: "7 days" }).click();
    await expect(page.getByText("In the normal range")).toBeVisible();
    await expect(page.getByText("25 % of readings")).toBeVisible({ timeout: 20_000 });

    // Sugar: the same number reads differently by when it was taken.
    await page.getByRole("tab", { name: "Blood sugar" }).click();
    await page.getByLabel("Sugar (mg/dL)").fill("110");
    await page.getByLabel("When").selectOption("fasting");
    await page.getByRole("button", { name: "Log now" }).click();
    await expect(page.getByText("Above the usual range").first()).toBeVisible({ timeout: 20_000 });
    await page.getByLabel("When").selectOption("after_meal");
    await page.getByRole("button", { name: "Log now" }).click();
    await expect(page.getByText("In the usual range").first()).toBeVisible({ timeout: 20_000 });

    // Weight and BMI in gentle words.
    await page.getByRole("tab", { name: "Weight and BMI" }).click();
    await page.getByLabel("Weight today (kg)").fill("not a number");
    await page.getByRole("button", { name: "Log now" }).click();
    await expect(page.getByText("Enter your weight in kg, for example 64.5.")).toBeVisible();
    await expectNoHorizontalScroll(page);

    // Privacy: sharing is on by default, reminders are the patient's choice; erase everything.
    const share = page.getByRole("checkbox", { name: /Let doctors I give access to see my blood pressure and sugar summary/ });
    await expect(share).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Blood pressure", exact: true })).not.toBeChecked();
    await page.getByRole("button", { name: "Delete all blood pressure and sugar data" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete everything" }).click();
    await page.getByRole("tab", { name: "Blood pressure" }).click();
    await expect(page.getByText("No readings yet. Log your first one below.")).toBeVisible({ timeout: 20_000 });
  });

  test("@mobile the health tracker fits a 390px phone on every tab", async ({ page }) => {
    await signInAs(page, fixtures().users.vitalsPatientPhone);
    await page.goto("/dashboard/patient/vitals");
    await expect(page.getByRole("heading", { name: "Blood pressure, sugar and weight" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    for (const name of ["Blood sugar", "Weight and BMI", "Blood pressure"]) {
      await page.getByRole("tab", { name }).click();
      await expectNoHorizontalScroll(page);
    }
    await expect(page.getByRole("button", { name: "Delete all blood pressure and sugar data" })).toBeVisible();
  });
});
