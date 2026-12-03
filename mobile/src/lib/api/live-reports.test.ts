/**
 * @jest-environment node
 *
 * Contract test for the report endpoints against a REAL backend (see live.test.ts for how to run it). It uploads a
 * sample lab report from ocr_samples/ as a throwaway patient (the acceptance cleanup removes phase0-test- users).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { buildSignupPayload, EMPTY_SIGNUP } from "../../features/auth/validation";
import { signUp } from "../../features/auth/api";
import { fileAddress, reportsApi } from "../../features/reports/api";
import { ApiClient } from "./client";
import { ownAddressFetch } from "./live-support";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const run = url ? describe : describe.skip;
const SAMPLE = join(__dirname, "../../../../ocr_samples/lab01_cbc__digital.pdf");

function pdfForm(title?: string, department?: string, name = "lab01_cbc__digital.pdf", type = "application/pdf") {
  const form = new FormData();
  form.append("file", new Blob([readFileSync(SAMPLE)], { type }), name);
  if (title) form.append("title", title);
  if (department) form.append("department", department);
  return form;
}

async function patient(label: string, stamp: number) {
  const api = new ApiClient({ baseUrl: url!, tokens: memoryTokenStore(null), fetchImpl: ownAddressFetch() });
  const values = {
    ...EMPTY_SIGNUP,
    full_name: `phase0-test-Mobile ${label} Test`,
    email: `phase0-test-mobile${label}-${stamp}@example.com`,
    phone: `0${label === "reports" ? 6 : 7}${String(stamp).slice(-9)}`,
    password: "longenough1",
    confirm_password: "longenough1",
    cnic: label === "reports" ? "35202-1111111-1" : "35202-2222222-2",
    date_of_birth: "1991-02-03",
    gender: "female",
  };
  await api.adoptTokens(await signUp(api, buildSignupPayload(values)));
  return api;
}

run("the report endpoints against the real backend", () => {
  const stamp = Date.now();
  let api: ApiClient;
  let reportId = 0;

  beforeAll(async () => {
    api = await patient("reports", stamp);
  });

  it("uploads a lab report, reads it, and returns a summary, a status and a signed link to the file", async () => {
    const report = await reportsApi.upload(api, pdfForm("Blood count, test"));
    reportId = report.id;
    expect(report.title).toBe("Blood count, test");
    expect(report.ocr_status).toBe("COMPLETED");
    expect((report.extracted_text ?? "").length).toBeGreaterThan(20);
    expect((report.summary ?? report.patient_summary ?? "").length).toBeGreaterThan(10);
    expect(["SAFE", "CAUTION", "HIGH_RISK", "NOT_VALIDATED"]).toContain(report.validation_status);
    expect(report.file_access_url).toMatch(/^files\/.+\?exp=\d+&uid=\d+&sig=/);
  });

  it("serves the original file through the signed link, and refuses a link that was changed", async () => {
    const report = await reportsApi.one(api, reportId);
    const link = fileAddress(url!, report.file_access_url)!;
    const response = await fetch(link);
    expect(response.status).toBe(200);
    expect(new TextDecoder().decode((await response.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
    const tampered = await fetch(link.replace(/sig=[^&]+/, "sig=00"));
    expect(tampered.status).toBe(403);
  });

  it("lists it, and finds it by search, department and status", async () => {
    const all = await reportsApi.list(api, { q: "", department: "", status: "" }, 0);
    expect(all.items.map((r) => r.id)).toContain(reportId);
    expect(all.total).toBeGreaterThanOrEqual(1);
    const found = await reportsApi.list(api, { q: "blood count", department: "", status: "" }, 0);
    expect(found.items.map((r) => r.id)).toContain(reportId);
    const none = await reportsApi.list(api, { q: "zzzz-nothing-matches", department: "", status: "" }, 0);
    expect(none.items).toHaveLength(0);
    const report = await reportsApi.one(api, reportId);
    const byDepartment = await reportsApi.list(api, { q: "", department: report.department_slug, status: "" }, 0);
    expect(byDepartment.items.map((r) => r.id)).toContain(reportId);
    const byStatus = await reportsApi.list(
      api,
      { q: "", department: "", status: report.validation_status as never },
      0,
    );
    expect(byStatus.items.map((r) => r.id)).toContain(reportId);
  });

  it("refuses an unknown department in plain words, and tiles count the report", async () => {
    await expect(reportsApi.list(api, { q: "", department: "nonsense", status: "" }, 0)).rejects.toMatchObject({
      kind: "validation",
      message: expect.stringContaining("Unknown department"),
    });
    const tiles = await reportsApi.tiles(api);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.reduce((sum, tile) => sum + tile.total_reports, 0)).toBeGreaterThanOrEqual(1);
  });

  it("explains the report in simple words, with a disclaimer, and answers a question with its history", async () => {
    const explanation = await reportsApi.explanation(api, reportId);
    expect(explanation.readable).toBe(true);
    expect(explanation.headline.length).toBeGreaterThan(5);
    expect(explanation.disclaimer.length).toBeGreaterThan(10);
    expect(explanation.results.length).toBeGreaterThan(0);
    for (const result of explanation.results) {
      expect(["above", "below", "within", "unknown", "unreadable"]).toContain(result.position);
      expect(result.name.length).toBeGreaterThan(0);
    }
    const first = await reportsApi.ask(api, reportId, { question: "What does this report show?", history: [] });
    expect(first.answer.length).toBeGreaterThan(5);
    expect(first.disclaimer.length).toBeGreaterThan(5);
    const second = await reportsApi.ask(api, reportId, {
      question: "Explain it in more detail",
      topic: explanation.results[0].key,
      history: [
        { role: "patient", text: "What does this report show?" },
        { role: "assistant", text: first.answer },
      ],
    });
    expect(second.answer.length).toBeGreaterThan(5);
  });

  it("refuses a question that is too short, in words", async () => {
    const error = await reportsApi.ask(api, reportId, { question: "hi", history: [] }).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: "validation" });
    expect((error as Error).message).not.toMatch(/[{}\[\]]/);
  });

  it("returns the health flags in the shape the app reads", async () => {
    const flags = await reportsApi.flags(api);
    expect(Array.isArray(flags.reports)).toBe(true);
    expect(typeof flags.high_risk_reports).toBe("number");
    expect(Array.isArray(flags.conditions_mentioned)).toBe(true);
  });

  it("renames it, corrects its text (marking it as checked by the patient), and can read it again", async () => {
    const renamed = await reportsApi.update(api, reportId, { title: "Blood count, renamed" });
    expect(renamed.title).toBe("Blood count, renamed");
    const corrected = await reportsApi.update(api, reportId, {
      extracted_text: "Hemoglobin 13.2 g/dL\nWBC 6.1 x10^3/uL",
    });
    expect(corrected.ocr_status).toBe("REVIEWED");
    expect(corrected.extracted_text).toContain("Hemoglobin 13.2");
    const again = await reportsApi.readAgain(api, reportId);
    expect(again.ocr_status).toBe("COMPLETED");
  });

  it("refuses a file of a kind that is not supported, in the server's words", async () => {
    const error = await reportsApi
      .upload(api, pdfForm("Bad", undefined, "run.exe", "application/octet-stream"))
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      kind: "validation",
      message: expect.stringContaining("Only PDF, Word (.docx), JPG, PNG, WebP, HEIC and TIFF"),
    });
  });

  it("keeps one patient's report away from another, then deletes it", async () => {
    const stranger = await patient("other", stamp);
    await expect(reportsApi.one(stranger, reportId)).rejects.toMatchObject({ kind: "notFound" });
    await expect(reportsApi.remove(stranger, reportId)).rejects.toMatchObject({ kind: "notFound" });
    await reportsApi.remove(api, reportId);
    await expect(reportsApi.one(api, reportId)).rejects.toMatchObject({ kind: "notFound" });
  });

  it("does not let someone without a session see any report", async () => {
    const anonymous = new ApiClient({ baseUrl: url!, tokens: memoryTokenStore(null), fetchImpl: ownAddressFetch() });
    await expect(reportsApi.list(anonymous, { q: "", department: "", status: "" }, 0)).rejects.toMatchObject({
      kind: "unauthorized",
    });
  });
});
