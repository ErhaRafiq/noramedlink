import { expect, test } from "@playwright/test";

test.describe("the privacy page", () => {
  test("says how the AI-written summaries work and links Google's terms and prohibited use policy", async ({ page }) => {
    await page.goto("/privacy");
    const section = page.getByRole("region", { name: "AI-written summaries (MedGemma)" });
    await expect(section).toBeVisible();
    await expect(section.getByText("AI-generated (MedGemma), not clinically validated")).toBeVisible();
    await expect(section.getByText(/Nothing about you is sent to Google or to any outside service/)).toBeVisible();
    await expect(section.getByText(/Nora MedLink is not a medical device/)).toBeVisible();

    const terms = section.getByRole("link", { name: "Health AI Developer Foundations terms of use" });
    await expect(terms).toHaveAttribute("href", "https://developers.google.com/health-ai-developer-foundations/terms");
    const policy = section.getByRole("link", { name: "Health AI Developer Foundations prohibited use policy" });
    await expect(policy).toHaveAttribute("href", "https://developers.google.com/health-ai-developer-foundations/prohibited-use-policy");
    for (const link of [terms, policy]) {
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
    }
  });

  test("fits a phone screen @mobile", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByRole("region", { name: "AI-written summaries (MedGemma)" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
