import { expect, test } from "@playwright/test";

import { fixtures } from "./support/fixtures-file";
import { alertWithText, expectNoHorizontalScroll, signInAs } from "./support/session";

const INVALID_CODE = "Invalid or expired patient dashboard OTP.";

test.describe("doctor access to a patient file", () => {
  test("a wrong code is refused", async ({ page }) => {
    await signInAs(page, fixtures().users.doctor);
    await page.goto("/dashboard/doctor/patients");
    await page.getByLabel("One-time code").fill("000000");
    await page.getByRole("button", { name: "Unlock file" }).click();
    await expect(alertWithText(page, INVALID_CODE)).toBeVisible();
    await expect(page.getByText(/e2e blood panel/)).toHaveCount(0);
  });

  test("patient code → doctor unlocks the file → doctor ends access", async ({ browser }) => {
    const { users, run } = fixtures();

    const patientContext = await browser.newContext();
    const patientPage = await patientContext.newPage();
    await signInAs(patientPage, users.patient);
    await patientPage.goto("/dashboard/patient#care-team");
    await patientPage.getByRole("button", { name: "Generate code" }).click();
    const code = (await patientPage.getByText(/^\d{6}$/).textContent())?.trim() ?? "";
    expect(code).toMatch(/^\d{6}$/);
    await patientContext.close();

    const doctorContext = await browser.newContext();
    const page = await doctorContext.newPage();
    await signInAs(page, users.doctor);
    await page.goto("/dashboard/doctor/patients");
    await page.getByLabel("One-time code").fill(code);
    await page.getByRole("button", { name: "Unlock file" }).click();

    // Unlocking opens the patient's own page; the report is on its Reports tab.
    await expect(page).toHaveURL(new RegExp(`/dashboard/doctor/patients/${users.patient.id}$`), { timeout: 30_000 });
    await expect(page.getByText(users.patient.fullName).first()).toBeVisible();
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await expect(page.getByText(new RegExp(`e2e blood panel ${run}`)).first()).toBeVisible({ timeout: 30_000 });

    // The code works once.
    await page.goto("/dashboard/doctor/patients");
    await page.getByLabel("One-time code").fill(code);
    await page.getByRole("button", { name: "Unlock file" }).click();
    await expect(alertWithText(page, INVALID_CODE)).toBeVisible();

    // Ending the consultation sends the doctor back to the list, where the patient is gone.
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}`);
    await page.getByRole("button", { name: "End consultation" }).click();
    await expect(page).toHaveURL(/\/dashboard\/doctor\/patients$/, { timeout: 30_000 });
    await expect(page.getByText(users.patient.fullName)).toHaveCount(0, { timeout: 30_000 });
    await doctorContext.close();
  });

  test("the doctor dashboard fits a phone screen @mobile", async ({ page }) => {
    await signInAs(page, fixtures().users.doctor);
    await page.goto("/dashboard/doctor/patients");
    await expect(page.getByLabel("One-time code")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.goto("/dashboard/doctor");
    await expect(page.getByRole("navigation", { name: "Main sections" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});

test.describe("clinical summary for the doctor", () => {
  test("builds the patient's summary by fixed rules, with flags, sources and versions", async ({ page }) => {
    test.skip(fixtures().aiKeySet, "regenerating asks the AI to word the key findings (paid service)");
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}`);

    const card = page.locator("#clinical-summary");
    await expect(card.getByText("Up to date")).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("heading", { name: users.patient.fullName })).toBeVisible();
    const abnormal = card.getByRole("region", { name: "Abnormal results" });
    await expect(abnormal).toContainText("eGFR 25");
    await expect(abnormal).toContainText("Why:");
    await expect(abnormal).toContainText("Source:");
    await expect(card.getByRole("region", { name: "Conditions mentioned in reports" })).toContainText("diabetes mellitus");
    await expect(card.getByText("Built by fixed rules from the patient's records.", { exact: true })).toBeVisible();
    const body = card.getByRole("region", { name: "Body measurements" });
    await expect(body).toContainText("Weight:");
    await expect(body).toContainText("Pregnancy status:");

    // Nothing changed: regenerating keeps the same version (other tests may have added weight readings first).
    const version = await card.getByLabel("Version").inputValue();
    await card.getByRole("button", { name: "Regenerate" }).click();
    await expect(card.getByText("Up to date")).toBeVisible();
    await expect(card.getByText(new RegExp(`^Version ${version} ·`))).toBeVisible();
    await expect(card.getByLabel("Version")).toHaveValue(version);
  });

  test("the clinical summary fits a phone screen @mobile", async ({ page }) => {
    test.skip(fixtures().aiKeySet, "regenerating asks the AI to word the key findings (paid service)");
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}`);
    await expect(page.locator("#clinical-summary").getByText("Abnormal results")).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });

  // MedGemma writes the paragraph in the background. The model is off in these runs, so the server's answers are changed on
  // the way to the page to show each state the doctor can see.
  const AI_LABEL = "AI-generated (MedGemma), not clinically validated";
  const PARAGRAPH = "Creatinine is above range and is the finding to review first; diabetes is mentioned in the reports as a long-term condition.";

  async function showAiProgress(page: import("@playwright/test").Page, ai: (call: number) => Record<string, unknown>) {
    let calls = 0;
    const change = (summary: { content: { key_findings: Record<string, unknown> } } | null, call: number) => {
      if (!summary) return;
      const key = summary.content.key_findings;
      const state = ai(call);
      key.ai = state;
      if (state.status === "ready") {
        key.text = PARAGRAPH;
        key.source = "medgemma";
      }
    };
    await page.route(/\/clinical-summary$/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      calls += 1;
      change(body.summary, calls);
      await route.fulfill({ response, json: body });
    });
    await page.route(/\/clinical-summary\/regenerate$/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      change(body.summary, 1);
      await route.fulfill({ response, json: body });
    });
  }

  async function openSummary(page: import("@playwright/test").Page) {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}`);
    return page.locator("#clinical-summary");
  }

  test("while the AI paragraph is being written the doctor sees that, with the rule sentence, then the labelled paragraph", async ({ page }) => {
    test.skip(fixtures().aiKeySet, "regenerating asks the AI to word the key findings (paid service)");
    // The model "finishes" only when the test says so, not after a fixed time: a slow page load must not miss the writing state.
    let finished = false;
    await showAiProgress(page, () => (finished ? { status: "ready", label: AI_LABEL } : { status: "writing", label: AI_LABEL }));
    const card = await openSummary(page);
    const banner = card.getByRole("status").filter({ hasText: "Summary is being written" });
    await expect(banner).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText("Summary is being written", { exact: true })).toBeVisible(); // the header badge
    await expect(card.getByRole("button", { name: "Regenerate" })).toBeDisabled();
    await expect(card.getByText(/result\(s\) outside the rules|medicine\(s\) listed|long-term conditions mentioned/).first()).toBeVisible(); // the rule sentence stays meanwhile
    await expect(card.getByText(PARAGRAPH)).toHaveCount(0);

    // Now the model finishes: the page asks again by itself (every 5 seconds) and swaps the paragraph in, with its label.
    finished = true;
    await expect(card.getByText(PARAGRAPH)).toBeVisible({ timeout: 20_000 });
    await expect(card.getByText(`${AI_LABEL}.`)).toBeVisible();
    await expect(banner).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Regenerate" })).toBeEnabled();
  });

  test("a paragraph that failed a check is not shown: the rule sentence stays and the reason is given", async ({ page }) => {
    test.skip(fixtures().aiKeySet, "regenerating asks the AI to word the key findings (paid service)");
    const reason = "The AI wording copied the facts line by line instead of writing a paragraph, so it was not used";
    await showAiProgress(page, () => ({ status: "rejected", label: AI_LABEL, reason, reason_codes: ["copies_facts"] }));
    const card = await openSummary(page);
    await expect(card.getByText(`AI wording not used: ${reason}.`)).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(PARAGRAPH)).toHaveCount(0);
    await expect(card.getByText("Summary is being written")).toHaveCount(0);
    await expect(card.getByText(`${AI_LABEL}.`)).toHaveCount(0);
  });
});

test.describe("prescribing with the medication-safety check", () => {
  test("a contraindicated medicine is flagged, a ranked alternative replaces it, and the patient sees the prescription", async ({ browser }) => {
    const { users } = fixtures();
    const doctorContext = await browser.newContext();
    const page = await doctorContext.newPage();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}/medicines`);

    const card = page.locator("#prescribe");
    await card.getByRole("combobox", { name: "Add a medicine" }).fill("glucophag");
    await card.getByRole("option", { name: /Glucophage/ }).click();
    const check = card.getByRole("region", { name: /Safety check: Glucophage/ });
    await expect(check).toContainText("Contraindicated", { timeout: 30_000 });
    await expect(check).toContainText("metformin with eGFR < 30");
    await expect(check).toContainText("Why: Latest eGFR: 25");
    await expect(check).toContainText("Safer alternatives for this patient, ranked");

    // Choose the first ranked alternative; it is re-checked and needs no justification.
    await check.getByRole("button", { name: "Use instead" }).first().click();
    await expect(card.getByText("Chosen instead of Glucophage.")).toBeVisible();
    await expect(card.getByText(/high-risk alert\(s\) need your written reason/)).toHaveCount(0, { timeout: 30_000 });
    await card.getByRole("button", { name: "Confirm prescription" }).click();
    await expect(card.getByText("Prescription saved.")).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("heading", { name: "Prescriptions for this patient" })).toBeVisible();
    await doctorContext.close();

    const patientContext = await browser.newContext();
    const patientPage = await patientContext.newPage();
    await signInAs(patientPage, users.patient);
    await patientPage.goto("/dashboard/patient#prescriptions");
    const mine = patientPage.locator("#prescriptions");
    await expect(mine.getByRole("heading", { name: "Prescriptions from your doctors" })).toBeVisible();
    await expect(mine).toContainText(users.doctorWithAccess.fullName);
    await expect(mine).toContainText(/once a day/i);
    await patientContext.close();
  });

  test("a high-risk alert needs a written reason before the prescription is confirmed", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}/medicines`);
    const card = page.locator("#prescribe");
    await card.getByRole("combobox", { name: "Add a medicine" }).fill("brufen");
    await card.getByRole("option", { name: /Brufen/ }).click();
    await expect(card.getByText(/high-risk alert\(s\) need your written reason/)).toBeVisible({ timeout: 30_000 });
    await card.getByRole("button", { name: "Confirm prescription" }).click();

    const dialog = page.getByRole("dialog", { name: "Prescribe despite high-risk alerts?" });
    const confirm = dialog.getByRole("button", { name: "Confirm with these reasons" });
    await expect(confirm).toBeDisabled();
    // One reason per high-risk alert (the optional notes box gets one too).
    for (const field of await dialog.getByRole("textbox").all()) {
      await field.fill("Short course agreed with the patient; kidney function rechecked in 3 days.");
    }
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(card.getByText("Prescription saved.")).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/alert\(s\) overridden/).first()).toBeVisible();
  });

  test("the prescribing panel fits a phone screen @mobile", async ({ page }) => {
    const { users } = fixtures();
    await signInAs(page, users.doctorWithAccess);
    await page.goto(`/dashboard/doctor/patients/${users.patient.id}/medicines`);
    const card = page.locator("#prescribe");
    await card.getByRole("combobox", { name: "Add a medicine" }).fill("glucophag");
    await card.getByRole("option", { name: /Glucophage/ }).click();
    await expect(card.getByText("Safer alternatives for this patient, ranked")).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  });
});
