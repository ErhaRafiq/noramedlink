import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

const TITLE = "Seasonal flu e2e";

test.describe("diagnoses and suggested tests", () => {
  test.describe.configure({ mode: "serial" });

  test("a doctor writes a diagnosis and a test; the patient reads the diagnosis and ticks the test off", async ({ page }) => {
    test.setTimeout(120_000);
    const { users } = fixtures();

    // Doctor: write a diagnosis, publish it.
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}/diagnoses`);
    const card = page.locator("#diagnoses");
    await expect(card.getByRole("heading", { name: `Diagnoses for ${users.patient.fullName}` })).toBeVisible({ timeout: 30_000 });
    await card.getByRole("button", { name: "Write diagnosis" }).click();
    await card.getByLabel("Condition or title").fill(TITLE);
    await card.getByLabel("Severity").selectOption("moderate");
    await card.getByLabel("What this means for you (written for the patient)").fill("A common virus. It should settle with rest.");
    const editor = card.getByRole("textbox", { name: "Detailed notes" });
    await editor.click();
    await page.keyboard.type("Rest and drink water");
    await card.getByLabel("Lifestyle advice").fill("Sleep early.");
    await card.getByRole("button", { name: "Publish to patient" }).click();
    await expect(card.getByText(TITLE)).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText("Shared with the patient", { exact: true })).toBeVisible();

    // Doctor: suggest a test.
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}/tests`);
    const tests = page.locator("#tests");
    await tests.getByRole("button", { name: "Suggest tests" }).click();
    await tests.getByLabel("Choose a test").selectOption("HbA1c");
    await tests.getByLabel("Why it is needed").fill("Check long-term sugar");
    await tests.getByLabel("Urgency").selectOption("soon");
    await tests.getByRole("button", { name: "Suggest to patient" }).click();
    await expect(tests.getByText("HbA1c")).toBeVisible({ timeout: 30_000 });

    // Patient: reads both.
    await signInAs(page, users.patient);
    await page.goto("/dashboard/patient/diagnoses");
    await expect(page.getByRole("heading", { name: TITLE })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("A common virus. It should settle with rest.")).toBeVisible();
    await page.getByRole("button", { name: "Read more" }).click();
    await expect(page.getByText("Rest and drink water")).toBeVisible();

    await page.goto("/dashboard/patient/tests");
    await expect(page.getByRole("heading", { name: "HbA1c" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Soon", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Mark done" }).click();
    await expect(page.getByText("Done", { exact: true })).toBeVisible({ timeout: 30_000 });
  });

  test("a patient with nothing yet sees honest empty states", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.patientEmpty);
    await page.goto("/dashboard/patient/diagnoses");
    await expect(page.getByText("No diagnoses yet")).toBeVisible({ timeout: 30_000 });
    await page.goto("/dashboard/patient/tests");
    await expect(page.getByText("No tests yet")).toBeVisible({ timeout: 30_000 });
  });

  test("@mobile the diagnosis and test pages do not scroll sideways on a phone", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.patient);
    await page.goto("/dashboard/patient/diagnoses");
    await expect(page.getByRole("heading", { name: "My diagnoses" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    await page.goto("/dashboard/patient/tests");
    await expect(page.getByRole("heading", { name: "My tests" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}/diagnoses`);
    await expect(page.locator("#diagnoses").getByRole("heading", { name: `Diagnoses for ${users.patient.fullName}` })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
