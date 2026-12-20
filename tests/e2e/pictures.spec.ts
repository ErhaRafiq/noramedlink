import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { tinyPng as greyPng } from "./support/png";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("pictures: X-rays and photos", () => {
  test("an X-ray is saved as a picture and the report page explains the AI reading honestly", async ({ page }) => {
    test.skip(fixtures().aiKeySet, "would call an LLM (paid service)");
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient#report-upload");
    await page.locator("input[type=file]").first().setInputFiles({ name: "e2e-chest.png", mimeType: "image/png", buffer: greyPng() });
    await page.getByLabel("What are you uploading").selectOption("xray");
    await page.getByLabel("Report title").fill("phase0-test e2e xray");
    await page.getByRole("button", { name: "Upload 1 File(s)" }).click();
    await expect(page.getByText("Saved · picture for AI to look at")).toBeVisible({ timeout: 30_000 });

    await page.getByRole("button", { name: /^phase0-test e2e xray/ }).click();
    const card = page.getByRole("region", { name: "AI look at your picture" });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/not switched on/)).toBeVisible();
    await expect(card.getByText("AI-generated, advisory, verify with a clinician.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Summary", exact: true })).toHaveCount(0); // no invented text summary
    await expect(page.getByRole("heading", { name: "Original file" })).toBeVisible();
  });

  test("the upload choice and the report card fit a phone screen @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient#report-upload");
    await page.locator("input[type=file]").first().setInputFiles({ name: "e2e-chest.png", mimeType: "image/png", buffer: greyPng() });
    await expect(page.getByLabel("What are you uploading")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
