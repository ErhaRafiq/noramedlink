import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.85" } });

test.describe("patient help chat", () => {
  test("a patient asks how to book, and is warned about an emergency", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/doctors");
    await page.getByRole("button", { name: "Help chat" }).click();
    const chat = page.getByRole("dialog", { name: "Help chat" });
    await expect(chat).toContainText("cannot see your health records");

    await chat.getByLabel("Your question").fill("How do I book an appointment?");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByRole("link", { name: "Find a doctor" })).toBeVisible({ timeout: 30_000 });

    await chat.getByLabel("Your question").fill("I have chest pain and cannot breathe");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByText(/Call 1122/).last()).toBeVisible({ timeout: 30_000 });

    await chat.getByRole("button", { name: "Clear" }).click();
    await expect(chat).toContainText("Hello!");
    await page.keyboard.press("Escape");
    await expect(chat).toHaveCount(0);
  });

  test("a doctor does not get the chat", async ({ page }) => {
    await signInAs(page, fixtures().users.doctor);
    await page.goto("/doctors");
    await expect(page.getByRole("navigation", { name: "Main sections" }).first()).toBeAttached({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Help chat" })).toHaveCount(0);
  });

  test("@mobile the chat fits a 390px phone", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/doctors");
    await page.getByRole("button", { name: "Help chat" }).click();
    await expect(page.getByRole("dialog", { name: "Help chat" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
