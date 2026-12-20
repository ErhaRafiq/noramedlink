import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.83" } });

test.describe("navigation and font styles", () => {
  test("signed-in pages use the left sidebar, not the top navigation bar", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/doctors");
    await expect(page.getByRole("navigation", { name: "Main sections" }).first()).toBeAttached({ timeout: 30_000 });
    await expect(page.getByRole("navigation", { name: "Main", exact: true })).toHaveCount(0);
    const nav = page.getByRole("navigation", { name: "Main sections" }).first();
    await expect(nav.getByRole("link", { name: "Find a doctor" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Recommend a specialist" })).toBeAttached();
    await expectNoHorizontalScroll(page);
  });

  test("public pages keep a simple top bar", async ({ page }) => {
    await page.goto("/about");
    await expect(page.getByRole("navigation", { name: "Main", exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("navigation", { name: "Main sections" })).toHaveCount(0);
  });

  test("the font style can be changed, and is remembered", async ({ page }) => {
    await page.goto("/");
    const attr = () => page.evaluate(() => document.documentElement.getAttribute("data-font"));
    expect(await attr()).toBeNull();
    await page.getByRole("button", { name: "Font style" }).first().click();
    await page.getByRole("button", { name: /Classic serif/ }).click();
    expect(await attr()).toBe("serif");
    await page.reload();
    expect(await attr()).toBe("serif"); // applied before the first paint
    await page.getByRole("button", { name: "Font style" }).first().click();
    await page.getByRole("button", { name: /^Default Poppins/ }).click();
    expect(await attr()).toBeNull();
  });

  test("@mobile a signed-in page fits a 390px phone with the section chips", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/doctors");
    await expect(page.getByRole("navigation", { name: "Main sections" }).first()).toBeAttached({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
