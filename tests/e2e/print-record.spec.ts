import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

// Its own client for the sign-in rate limit.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.57" } });

test.describe("printable health record", () => {
  test("a patient reaches it from the dashboard and sees every section, with the advisory note", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient");
    await page.getByRole("link", { name: "Print my record" }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/patient\/print$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    for (const title of ["Personal details", "Weight, height and BMI", "Allergies", "Long-term conditions", "Diagnoses", "Current medicines"]) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }
    await expect(page.getByText("In an emergency, call 1122.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeEnabled();
  });

  test("it shows only the signed-in patient's own record", async ({ page }) => {
    const { patient, patientEmpty } = fixtures().users;
    await signInAs(page, patientEmpty);
    await page.goto("/dashboard/patient/print");
    await expect(page.getByRole("heading", { level: 1, name: patientEmpty.fullName })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(patient.fullName)).toHaveCount(0);
  });

  test("printed, it has the letterhead and the patient's name, and no site menu", async ({ page }) => {
    const { patientEmpty } = fixtures().users;
    await signInAs(page, patientEmpty);
    await page.goto("/dashboard/patient/print");
    await expect(page.getByRole("heading", { level: 1, name: patientEmpty.fullName })).toBeVisible({ timeout: 30_000 });
    await page.emulateMedia({ media: "print" });
    const paper = page.getByRole("article");
    await expect(paper.getByText("Nora MedLink", { exact: true })).toBeVisible();
    await expect(paper.getByText("Health record summary")).toBeVisible();
    await expect(paper.getByRole("heading", { level: 1, name: patientEmpty.fullName })).toBeVisible();
    await expect(page.locator(".site-chrome:visible")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  });

  test("a signed-out visitor is sent to sign in", async ({ page }) => {
    await page.goto("/dashboard/patient/print");
    await expect(page).toHaveURL(/\/login/);
  });

  test("it fits a phone screen @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient/print");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
