import { expect, test } from "@playwright/test";

import { BASE_URL, fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

/** Day group, one control inside it (the editor draws a desktop and a phone copy; only one is visible). */
const control = (day: ReturnType<import("@playwright/test").Page["getByRole"]>, label: string) => day.getByLabel(label, { exact: true }).locator("visible=true");

test.describe("weekly hours: one range a day", () => {
  test("a doctor sets 9-1 on Monday, copies it to the weekdays and patients see 10-minute slots", async ({ page }) => {
    const doctor = fixtures().users.doctorHours;
    await signInAs(page, doctor);
    await page.goto("/profile");
    const hours = page.getByRole("region", { name: "Weekly hours" });
    await expect(hours.getByLabel("Appointment length")).toBeVisible({ timeout: 30_000 });
    await expect(hours.getByLabel("Appointment length")).toHaveValue("10");

    const monday = hours.getByRole("group", { name: "Monday", exact: true });
    await control(monday, "Monday from").selectOption("09:00");
    await control(monday, "Monday to").selectOption("13:00");
    await expect(monday.getByText("24 slots of 10 min").locator("visible=true")).toBeVisible();

    await hours.getByRole("button", { name: "Copy Monday to all weekdays" }).click();
    const friday = hours.getByRole("group", { name: "Friday", exact: true });
    await expect(control(friday, "Friday to")).toHaveValue("13:00");
    await hours.getByRole("button", { name: "Save weekly hours" }).click();
    await expect(hours.getByText(/Your weekly hours were saved/)).toBeVisible({ timeout: 20_000 });

    // Kept after a reload.
    await page.reload();
    const again = page.getByRole("region", { name: "Weekly hours" });
    await expect(control(again.getByRole("group", { name: "Monday", exact: true }), "Monday to")).toHaveValue("13:00", { timeout: 30_000 });

    // A patient (the public slot list) sees 24 ten-minute slots on a working day.
    const response = await fetch(`${BASE_URL}/api/backend/appointments/doctors/${doctor.id}/slots?days=10`);
    expect(response.status).toBe(200);
    const { days } = (await response.json()) as { days: { day: string; slots: { start: string }[] }[] };
    const full = days.find((d) => d.slots.length === 24);
    expect(full, "a weekday with the full 9-1 list of slots").toBeTruthy();
    const starts = full!.slots.map((s) => new Date(s.start).getTime());
    for (let i = 1; i < starts.length; i += 1) expect(starts[i] - starts[i - 1]).toBe(10 * 60_000);
  });

  test("presets, a second shift and friendly messages", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorHours);
    await page.goto("/profile");
    const hours = page.getByRole("region", { name: "Weekly hours" });
    await expect(hours.getByRole("button", { name: "Mornings 9–1" })).toBeVisible({ timeout: 30_000 });
    await hours.getByRole("button", { name: "Evenings 5–9" }).click();
    const tuesday = hours.getByRole("group", { name: "Tuesday", exact: true });
    await expect(control(tuesday, "Tuesday from")).toHaveValue("17:00");

    await tuesday.getByRole("button", { name: "Add break / second shift" }).locator("visible=true").click();
    // The second shift starts after the first; move it back into the first and the overlap is explained.
    await control(tuesday, "Tuesday from (second shift)").selectOption("18:00");
    await hours.getByRole("button", { name: "Save weekly hours" }).click();
    await expect(hours.getByText(/Tuesday: your two time ranges overlap/)).toBeVisible();

    await control(tuesday, "Tuesday to").selectOption("17:00");
    await hours.getByRole("button", { name: "Save weekly hours" }).click();
    await expect(hours.getByText(/Tuesday.*"To" time must be later/)).toBeVisible();
  });

  test("the clinic location card hides the numbers and says when search is off", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorHours);
    await page.goto("/profile");
    const clinic = page.getByRole("region", { name: "Clinic location" });
    await expect(clinic.getByRole("button", { name: "Use my current location" })).toBeVisible({ timeout: 30_000 });
    await expect(clinic.getByLabel("Latitude")).toHaveCount(0);
    await clinic.getByRole("button", { name: "Advanced" }).click();
    await expect(clinic.getByText(/Coordinates \(saved automatically\)/)).toBeVisible();
  });

  test("the hours and location cards fit a phone screen @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorHours);
    await page.goto("/profile");
    await expect(page.getByRole("region", { name: "Weekly hours" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Clinic location" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    // A day is one line until it is opened.
    const monday = page.getByRole("group", { name: "Monday", exact: true });
    await monday.getByRole("button", { expanded: false }).click();
    await expect(monday.getByLabel("Monday from").locator("visible=true")).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
