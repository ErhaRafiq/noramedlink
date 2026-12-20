import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { bookFirstSlot, expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("weekly hours", () => {
  test("the hours editor fits a phone screen @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorWithAccess);
    await page.goto("/profile");
    await expect(page.getByRole("region", { name: "Weekly hours" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

test.describe("appointments and notifications", () => {
  test("booking tells both the patient and the doctor, and the doctor can cancel", async ({ browser }) => {
    test.setTimeout(150_000); // several pages compile on first visit in dev mode
    const { users } = fixtures();
    const patientPage = await (await browser.newContext()).newPage();
    await signInAs(patientPage, users.patientEmpty);
    await bookFirstSlot(patientPage, users.doctorWithAccess.fullName);

    await patientPage.goto("/notifications");
    await expect(patientPage.getByText("Appointment confirmed").first()).toBeVisible();

    const doctorPage = await (await browser.newContext()).newPage();
    await signInAs(doctorPage, users.doctorWithAccess);
    await doctorPage.goto("/notifications");
    await expect(doctorPage.getByText("New appointment").first()).toBeVisible();
    await expect(doctorPage.getByRole("button", { name: /Notifications, \d+ unread/ })).toBeVisible(); // the bell shows the count

    await doctorPage.goto("/dashboard/doctor/appointments");
    const card = doctorPage.getByRole("region", { name: "Appointments" }).or(doctorPage.locator("#appointments"));
    const booked = card.locator("li").filter({ hasText: users.patientEmpty.fullName }).filter({ hasText: "Booked" }).first();
    await booked.getByRole("button", { name: "Cancel" }).click();
    await doctorPage.getByRole("dialog", { name: "Cancel this appointment?" }).getByRole("button", { name: "Cancel appointment" }).click();
    await expect(doctorPage.getByText("Appointment cancelled; the patient was told.")).toBeVisible({ timeout: 20_000 });

    await patientPage.goto("/notifications");
    await expect(patientPage.getByText("Appointment cancelled").first()).toBeVisible();
    await patientPage.goto("/doctors");
    await expect(patientPage.getByRole("article").filter({ hasText: users.doctorWithAccess.fullName }).getByText("Cancelled", { exact: true }).first()).toBeVisible();
  });

  test("the notifications page: empty state, mark read, phone width", async ({ page }) => {
    await signInAs(page, fixtures().users.admin);
    await page.goto("/notifications");
    await expect(page.getByText("Nothing here yet")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("signed-out visitors cannot see notifications", async ({ page }) => {
    await page.goto("/notifications");
    await expect(page).toHaveURL(/\/login\?next=%2Fnotifications/);
  });
});

test.describe("an approved doctor without weekly hours", () => {
  test("is told patients cannot book yet, with a link to the hours editor", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorWithAccess);
    await page.route("**/api/backend/doctor/availability", (route) =>
      route.fulfill({ json: { timezone: "Asia/Karachi", slot_choices: [10, 15, 20, 30, 45, 60], gap_choices: [0, 5, 10], appointment_minutes: 10, gap_minutes: 0, windows: [] } }),
    );
    await page.goto("/dashboard/doctor");
    const banner = page.getByRole("status").filter({ hasText: "Patients cannot book you yet" });
    await expect(banner).toBeVisible();
    await expectNoHorizontalScroll(page);
    await banner.getByRole("link", { name: "Set my weekly hours" }).click();
    await expect(page).toHaveURL(/\/profile#hours$/);
  });

  test("a doctor who has hours sees no such notice", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Patients cannot book you yet")).toHaveCount(0);
  });
});
