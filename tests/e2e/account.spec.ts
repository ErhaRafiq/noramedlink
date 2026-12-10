import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, loginThroughForm, signInAs } from "./support/session";

test.describe("account: password, email, deactivate", () => {
  test("changing the password signs out and the new password works", async ({ page }) => {
    const user = fixtures().users.accountPassword;
    const next = `${fixtures().password}-new`;
    await signInAs(page, user);
    await page.goto("/profile");
    const card = page.getByRole("region", { name: "Sign-in and security" });
    const form = card.getByRole("form", { name: "Change password" });

    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("Enter your current password.")).toBeVisible();
    await expect(form.getByText("Use at least 8 characters.")).toBeVisible();

    await form.getByLabel("Current password").fill("not-my-password");
    await form.getByLabel("New password", { exact: true }).fill(next);
    await form.getByLabel("Confirm new password").fill(next);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(form.getByText("That is not your current password.")).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/profile/); // a wrong password does not sign the person out

    await form.getByLabel("Current password").fill(fixtures().password);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(page).toHaveURL(/\/login\?notice=password-changed/, { timeout: 30_000 });
    await expect(page.getByText("Your password was changed. Sign in with the new one.")).toBeVisible();

    await loginThroughForm(page, user.email, next);
    await expect(page).toHaveURL(/\/dashboard\/patient/, { timeout: 30_000 });
  });

  test("an email change asks for the password and says a link was sent", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    const form = page.getByRole("region", { name: "Sign-in and security" }).getByRole("form", { name: "Change sign-in email" });
    await form.getByRole("button", { name: "Send confirmation link" }).click();
    await expect(form.getByText("Enter a valid email address.")).toBeVisible();
    await expect(form.getByText("Enter your current password.")).toBeVisible();

    await form.getByLabel("New email").fill("phase0-test-new-address@example.com");
    await form.getByLabel("Current password").fill(fixtures().password);
    await form.getByRole("button", { name: "Send confirmation link" }).click();
    await expect(form.getByText(/We sent a confirmation link to phase0-test-new-address@example\.com/)).toBeVisible({ timeout: 20_000 });
  });

  test("a confirmation link that is not valid is explained", async ({ page }) => {
    await page.goto("/confirm-email-change?token=not-a-real-link-not-a-real-link");
    await expect(page.getByText("This link did not work")).toBeVisible({ timeout: 20_000 });
    await page.goto("/confirm-email-change");
    await expect(page.getByText("This link has no code.")).toBeVisible();
  });

  test("deactivating signs out, and signing in again brings the account back", async ({ page }) => {
    const user = fixtures().users.accountClose;
    await signInAs(page, user);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Deactivate account" }).click();
    const dialog = page.getByRole("dialog", { name: "Deactivate your account?" });
    const confirm = dialog.getByRole("button", { name: "Deactivate my account" });
    await expect(confirm).toBeDisabled(); // the password comes first
    await dialog.getByLabel("Your password").fill("wrong-password");
    await confirm.click();
    await expect(dialog.getByText("That is not your current password.")).toBeVisible({ timeout: 20_000 });
    await dialog.getByLabel("Your password").fill(fixtures().password);
    await confirm.click();
    await expect(page).toHaveURL(/\/login\?notice=deactivated/, { timeout: 30_000 });

    await loginThroughForm(page, user.email);
    await expect(page).toHaveURL(/\/dashboard\/patient/, { timeout: 30_000 });
  });

  test("deleting needs the password and the word DELETE; cancelling deletes nothing", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account?" });
    const confirm = dialog.getByRole("button", { name: "Delete my account" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Your password").fill(fixtures().password);
    await expect(confirm).toBeDisabled(); // the word is still missing
    await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
    await expect(confirm).toBeEnabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/profile/);
  });

  test("an administrator is not offered account closing", async ({ page }) => {
    await signInAs(page, fixtures().users.admin);
    await page.goto("/profile");
    await expect(page.getByRole("region", { name: "Sign-in and security" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete account" })).toHaveCount(0);
  });

  test("the security cards fit a phone screen @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    await expect(page.getByRole("region", { name: "Sign-in and security" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
