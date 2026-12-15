import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("consultation decision support", () => {
  test("a doctor enters symptoms, confirms a diagnosis and sees sourced medicine options; nothing is prescribed", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    await page.getByRole("button", { name: new RegExp(`${users.patient.fullName} \\d+ reports?`) }).click();

    const card = page.locator("#consultation");
    await expect(card.getByRole("heading", { name: `Consultation: ${users.patient.fullName}` })).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText("History from the record")).toBeVisible();
    await expect(card.getByText("Missing or old information (not assumed normal)")).toBeVisible({ timeout: 30_000 });

    await card.getByRole("textbox", { name: "Symptom 1" }).fill("headache");
    await card.getByLabel("How long").fill("3 days");
    await card.getByLabel("Severity").selectOption("mild");
    await card.getByRole("button", { name: "Save symptoms and suggest diagnoses" }).click();
    await expect(card.getByText("Diagnosis (you decide)")).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/No diagnosis classifier is installed/)).toBeVisible();

    // A diagnosis the doctor picks from the ICD-10-CM search is theirs, so it is confirmed at once.
    await card.getByLabel("Add your own diagnosis (search ICD-10-CM)").fill("essential hypertension");
    await card.getByRole("button", { name: "Use this" }).first().click();
    await expect(card.getByText("Confirmed by you").first()).toBeVisible();

    await card.getByRole("button", { name: "Show medicine options" }).click();
    await expect(card.getByText("Medicine options for the confirmed diagnosis")).toBeVisible();
    await expect(card.getByText(/Advisory only: verify with a clinician/).first()).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/No prescription|not a prescription/i).first()).toBeVisible();
    await expect(card.getByText(/has no single registration/).first()).toBeVisible();
  });

  test("@mobile the consultation card does not scroll sideways on a phone", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    await page.getByRole("button", { name: new RegExp(`${users.patient.fullName} \\d+ reports?`) }).click();
    await expect(page.locator("#consultation").getByText("History from the record")).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
