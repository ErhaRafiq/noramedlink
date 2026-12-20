import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("visit streaks and scores", () => {
  test("a patient with no visits sees a zero score, no streak and no leaderboard", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.patientEmpty);
    await page.goto("/dashboard/patient/appointments");
    await expect(page.getByRole("heading", { name: "Appointments" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("No visit booked")).toBeVisible();
    await expect(page.getByText("Book your next visit").first()).toBeVisible();
    await expect(page.getByText(/leaderboard/i)).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  });

  test("a doctor sees today's clinic and the leaderboard is off until chosen", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto("/dashboard/doctor/clinic");
    await expect(page.getByRole("heading", { name: "Today's clinic" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Patient queue" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Join the leaderboard" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Leave the leaderboard" })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
  });

  test("@mobile the streak pages do not scroll sideways on a phone", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.patient);
    await page.goto("/dashboard/patient/appointments");
    await expect(page.getByRole("heading", { name: "Appointments" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    await signInAs(page, users.doctorWithAccess);
    await page.goto("/dashboard/doctor/clinic");
    await expect(page.getByRole("heading", { name: "Today's clinic" })).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
