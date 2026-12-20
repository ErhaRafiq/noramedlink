import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { expectNoHorizontalScroll, signInAs } from "./support/session";

test.describe("the doctor dashboard, one page per thing", () => {
  test("home shows summary tiles that open their own pages, and the sidebar has grouped links", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    const nav = page.getByRole("navigation", { name: "Doctor sections" });
    await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page", { timeout: 30_000 });
    for (const name of ["Appointments", "My patients", "Reports to review", "Home visits", "Schedule", "Settings"]) {
      await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
    }
    // Nothing that does not exist yet is listed.
    await expect(nav.getByRole("link", { name: /Messages|My feed|Diagnoses/ })).toHaveCount(0);

    const summary = page.getByRole("region", { name: "Summary" });
    await expect(summary.getByRole("link", { name: /Today's appointments/ })).toBeVisible({ timeout: 30_000 });
    await expect(summary.getByRole("link", { name: /Patients with access/ })).toBeVisible();
    await summary.getByRole("link", { name: /Reports to review/ }).click();
    await expect(page).toHaveURL(/\/dashboard\/doctor\/reports$/);
    await expect(page.getByRole("heading", { name: "Reports to review", level: 1 })).toBeVisible();
  });

  test("the sidebar collapses to icons and remembers it", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    await page.getByRole("button", { name: "Collapse the sidebar" }).click();
    await expect(page.getByRole("button", { name: "Expand the sidebar" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Expand the sidebar" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Expand the sidebar" }).click();
    await expect(page.getByRole("button", { name: "Collapse the sidebar" })).toBeVisible();
  });

  test("a patient's file has tabs and only the open tab renders; search finds the patient", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    await page.getByRole("combobox", { name: "Search my patients" }).fill(users.patient.fullName.slice(0, 18));
    await page.getByRole("listbox", { name: "Matching patients" }).getByRole("option", { name: users.patient.fullName }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/doctor/patients/${users.patient.id}$`));

    const tabs = page.getByRole("navigation", { name: "Patient sections" });
    for (const name of ["Overview", "Vitals", "Medicines", "Reports", "Consultation", "Diagnoses", "Tests"]) await expect(tabs.getByRole("link", { name })).toBeVisible();
    await expect(tabs.getByRole("link", { name: /Notes/ })).toHaveCount(0); // notes do not exist yet

    await expect(page.locator("#clinical-summary")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#prescribe")).toHaveCount(0); // not the open tab: not rendered
    await tabs.getByRole("link", { name: "Medicines" }).click();
    await expect(page).toHaveURL(/\/medicines$/);
    await expect(page.locator("#prescribe")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("#clinical-summary")).toHaveCount(0);
  });

  test("a patient without access gets an honest message, and an old #anchor link still lands on the right page", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patientEmpty.id}`);
    await expect(page.getByText("No access to this patient's records")).toBeVisible({ timeout: 30_000 });
    await page.goto("/dashboard/doctor#appointments");
    await expect(page).toHaveURL(/\/dashboard\/doctor\/appointments$/, { timeout: 30_000 });
    await page.goto("/dashboard/doctor#home-visits");
    await expect(page).toHaveURL(/\/dashboard\/doctor\/home-visits$/, { timeout: 30_000 });
  });

  test("on a phone there is a bottom bar with a More sheet @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.doctorWithAccess);
    await page.goto("/dashboard/doctor");
    const bar = page.getByRole("navigation", { name: "Main sections" });
    await expect(bar.getByRole("link", { name: "Appointments" })).toBeVisible({ timeout: 30_000 });
    await expect(bar.getByRole("link", { name: "Patients" })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await bar.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("dialog", { name: "More" }).getByRole("link", { name: "Home visits" })).toBeVisible();
    await bar.getByRole("link", { name: "Patients" }).click();
    await expect(page).toHaveURL(/\/dashboard\/doctor\/patients$/);
    await expectNoHorizontalScroll(page);
  });
});
