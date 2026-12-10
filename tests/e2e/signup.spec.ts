import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { alertWithText } from "./support/session";

test.describe("sign up", () => {
  test("shows field errors and role-specific fields", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter your full name.")).toBeVisible();
    await expect(page.getByText("Use 13 digits, e.g. 12345-1234567-1.")).toBeVisible();

    await page.getByLabel("Password", { exact: true }).fill("long-enough-1");
    await page.getByLabel("Confirm password").fill("something-else");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Passwords do not match.")).toBeVisible();

    await page.getByText("Doctor", { exact: true }).click();
    await expect(page.getByLabel("PMDC/PMC registration number")).toBeVisible();
    await expect(page.getByLabel("CNIC number")).toHaveCount(0);
    await expect(page.getByText("An administrator checks your registration")).toBeVisible();

    // Admin accounts are not offered on the public form, not even through ?role=admin.
    await expect(page.getByText("Admin", { exact: true })).toHaveCount(0);
    await page.goto("/signup?role=admin");
    await expect(page.getByLabel("Admin invite code")).toHaveCount(0);
    await expect(page.getByLabel("CNIC number")).toBeVisible();
  });

  test("the eye button shows and hides a typed password", async ({ page }) => {
    await page.goto("/signup");
    const password = page.getByLabel("Password", { exact: true });
    const confirm = page.getByLabel("Confirm password");
    await password.fill("Eye-test-pass-1");
    await confirm.fill("Eye-test-pass-1");
    await expect(password).toHaveAttribute("type", "password");
    await expect(confirm).toHaveAttribute("type", "password");

    // Each box has its own button; showing one leaves the other hidden.
    const showButtons = page.getByRole("button", { name: "Show password" });
    await expect(showButtons).toHaveCount(2);
    await showButtons.first().click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue("Eye-test-pass-1");
    await expect(confirm).toHaveAttribute("type", "password");
    await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");

    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");

    // Leaving the box hides it again, so a password is not left on screen.
    await showButtons.first().click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByLabel("Full name").click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("a new patient account opens the patient dashboard", async ({ page }) => {
    const { run } = fixtures();
    const email = `phase0-test-e2e-signup-${run}@example.com`;
    await page.goto("/signup?role=patient");
    await page.getByLabel("Full name").fill(`phase0-test-e2e signup ${run}`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Phone number").fill("0300 7654321");
    await page.getByLabel("Password", { exact: true }).fill("E2e-signup-pass-1");
    await page.getByLabel("Confirm password").fill("E2e-signup-pass-1");
    await page.getByLabel("CNIC number").fill("12345-1234567-1");
    await page.getByLabel("Date of birth").fill("1995-05-20");
    await page.getByLabel("Gender").selectOption("female");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/dashboard\/patient$/, { timeout: 30_000 });
    await expect(page.getByText("No reports uploaded yet.")).toBeVisible();
  });

  test("an email that is already registered is refused", async ({ page }) => {
    await page.goto("/signup?role=doctor");
    await page.getByLabel("Full name").fill("phase0-test-e2e duplicate");
    await page.getByLabel("Email").fill(fixtures().users.doctor.email);
    await page.getByLabel("Phone number").fill("0300 1112223");
    await page.getByLabel("Password", { exact: true }).fill("E2e-signup-pass-1");
    await page.getByLabel("Confirm password").fill("E2e-signup-pass-1");
    await page.getByLabel("PMDC/PMC registration number").fill("PMC 12345-P");
    await page.getByLabel("Specialization").fill("Cardiology");
    await page.getByLabel("Hospital or clinic").fill("Test Hospital");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(alertWithText(page, "Email already registered")).toBeVisible();
    await expect(page).toHaveURL(/\/signup/);
  });

  test("a PMDC number is never refused for its form", async ({ page }) => {
    await page.goto("/signup?role=doctor");
    const number = page.getByLabel("PMDC/PMC registration number");
    const refused = page.getByText("That number is not in a recognised form.");
    for (const typed of ["1815-K", "12345", "1815-AJKK", "P-12345", "1815-AJK", "12345-P", "100-S", "2000-b", "PMDC 1815 ajk"]) {
      await number.fill(typed);
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(refused).toHaveCount(0);
    }
  });
});
