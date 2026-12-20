import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.84" } });

// A 1x1 PNG; the server turns it into a 256 px square JPEG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.describe("profile picture", () => {
  test("a person can add, keep and remove a picture", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    const card = page.getByRole("region", { name: "Profile picture" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("img")).toHaveCount(0); // initials until a picture is added

    await card.getByLabel("Choose a profile picture").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
    await expect(card.getByText("Your picture is saved.")).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("img", { name: /^Picture of/ })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("region", { name: "Profile picture" }).getByRole("img", { name: /^Picture of/ })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("aside").getByRole("img", { name: /^Picture of/ })).toBeVisible();

    await page.getByRole("button", { name: "Remove picture" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove picture" }).click();
    await expect(page.getByText("Your picture is removed.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Profile picture" }).getByRole("img")).toHaveCount(0);
  });

  test("a file that is not a picture is explained, not sent", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    const card = page.getByRole("region", { name: "Profile picture" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await card.getByLabel("Choose a profile picture").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await expect(card.getByText("Please choose a picture")).toBeVisible();
  });

  test("@mobile the picture card fits a 390px phone", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/profile");
    await expect(page.getByRole("region", { name: "Profile picture" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
