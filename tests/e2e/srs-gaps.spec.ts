import { expect, test } from "@playwright/test";

import { BASE_URL, fixtures } from "./support/fixtures-file";
import { signInAs } from "./support/session";

// Its own client for the sign-in rate limits.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.71" } });

test.describe("text size control (SRS UI-9)", () => {
  test("the size changes, is remembered, and can be reset", async ({ page }) => {
    await page.goto("/");
    const size = () => page.evaluate(() => document.documentElement.style.fontSize);
    await page.getByRole("button", { name: "Larger text" }).first().click();
    expect(await size()).toBe("112.5%");
    await page.getByRole("button", { name: "Largest text" }).first().click();
    expect(await size()).toBe("125%");
    await page.reload();
    expect(await size()).toBe("125%"); // applied before the first paint, from what the device remembered
    await expect(page.getByRole("button", { name: "Largest text" }).first()).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Default text size" }).first().click();
    expect(await size()).toBe("");
  });

  test("it is on the patient, doctor and admin screens", async ({ browser }) => {
    const { users } = fixtures();
    for (const [user, path] of [
      [users.patientEmpty, "/dashboard/patient"],
      [users.doctorWithAccess, "/dashboard/doctor"],
      [users.admin, "/admin"],
    ] as const) {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await signInAs(page, user);
      await page.goto(path);
      await expect(page.getByRole("group", { name: "Text size" }).first()).toBeVisible({ timeout: 30_000 });
      await page.close();
    }
  });
});

test.describe("family history (Module 2)", () => {
  test("a patient records a relative's condition, and it is not described as usable by the medicine check", async ({ page }) => {
    await signInAs(page, fixtures().users.patientEmpty);
    await page.goto("/dashboard/patient#health-record");
    const card = page.locator("#health-record");
    await expect(card.getByRole("heading", { name: "My health record" })).toBeVisible({ timeout: 30_000 });
    const form = card.getByRole("form", { name: "Add to the health record" });
    await form.getByLabel("Type").selectOption("family_history");
    await expect(form.getByText("not used in the medicine check")).toBeVisible();
    await form.getByLabel("Name").fill("diabetes in my mother");
    await form.getByRole("button", { name: "Add to the record" }).click();
    const group = card.getByRole("region", { name: "Family history" });
    await expect(group.getByText("diabetes in my mother")).toBeVisible();
    await expect(group.getByText(/cannot use/i)).toHaveCount(0);
  });
});

test.describe("alerts for the administrator (SRS FR-14.4)", () => {
  test("five failed sign-ins raise an alert that stays until it is acknowledged", async ({ page }) => {
    const { users } = fixtures();
    const target = users.patientHomeF;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.72" },
        body: JSON.stringify({ email: target.email, password: "not-the-password" }),
      });
      expect(response.status).toBe(401);
    }
    await signInAs(page, users.admin);
    await page.goto("/admin");
    const alerts = page.getByRole("region", { name: "Alerts" });
    const mine = alerts.locator("li").filter({ hasText: target.email });
    await expect(mine.getByText("Repeated failed sign-ins")).toBeVisible({ timeout: 30_000 });
    await expect(mine.getByText(/reset the password/)).toBeVisible();
    await page.reload(); // still there: it stays until acknowledged
    await expect(alerts.locator("li").filter({ hasText: target.email })).toBeVisible({ timeout: 30_000 });
    await alerts.locator("li").filter({ hasText: target.email }).getByRole("button", { name: "Acknowledge" }).click();
    await expect(alerts.locator("li").filter({ hasText: target.email })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Admin dashboard" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("li").filter({ hasText: target.email }).filter({ hasText: "Repeated failed sign-ins" })).toHaveCount(0);
  });
});

test.describe("link for an online visit (SRS FR-4.2)", () => {
  test("the doctor adds a link and the patient is told it will appear before the visit", async ({ browser }) => {
    test.setTimeout(150_000);
    const { users } = fixtures();
    const patient = users.patientHomeA;
    const doctor = users.doctorWithAccess;

    // The patient books an online visit through the API (the booking dialog has its own tests).
    const slotsResponse = await fetch(`${BASE_URL}/api/backend/appointments/doctors/${doctor.id}/slots?days=7`);
    const slots = ((await slotsResponse.json()) as { days: Array<{ slots: Array<{ start: string; available: boolean }> }> }).days.flatMap((d) => d.slots);
    const open = slots.find((s) => s.available);
    expect(open, "an open slot").toBeTruthy();
    const booked = await fetch(`${BASE_URL}/api/backend/appointments`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${patient.token}` },
      body: JSON.stringify({ doctor_id: doctor.id, date: open!.start, mode: "online" }),
    });
    if (booked.status === 422) test.skip(true, "this fixture doctor does not offer online visits");
    expect(booked.status).toBe(201);

    const doctorPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await signInAs(doctorPage, doctor);
    await doctorPage.goto("/dashboard/doctor/appointments");
    const item = doctorPage.locator("#appointments li").filter({ hasText: patient.fullName }).filter({ hasText: "Online" }).first();
    await expect(item).toBeVisible({ timeout: 30_000 });
    await item.getByLabel("Meeting link for this online visit").fill("http://meet.example.com/not-secure");
    await item.getByRole("button", { name: "Save link" }).click();
    await expect(item.getByRole("alert")).toContainText("https://");
    await item.getByLabel("Meeting link for this online visit").fill("https://meet.example.com/e2e-room");
    await item.getByRole("button", { name: "Save link" }).click();
    await expect(doctorPage.getByText("Link saved; the patient was told.")).toBeVisible({ timeout: 20_000 });

    const patientPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await signInAs(patientPage, patient);
    await patientPage.goto("/dashboard/patient#appointments");
    const card = patientPage.locator("#appointments");
    await expect(card.getByText("The Join button appears 15 minutes before the start.")).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("link", { name: "Join the online visit" })).toHaveCount(0); // not yet: days away
    await expect(patientPage.getByText("meet.example.com")).toHaveCount(0); // the address is not in the page either
  });
});
