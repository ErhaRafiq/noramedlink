/**
 * @jest-environment node
 *
 * Contract test for the symptom checker and the patient side of home visits against a REAL backend (see live.test.ts).
 * It uses throwaway patients only (phase0-test- e-mail and name). Run it with:
 *   LIVE_API_URL=http://127.0.0.1:8000 npm run test:live
 */
import { signUp } from "../../features/auth/api";
import { buildSignupPayload, EMPTY_SIGNUP } from "../../features/auth/validation";
import { symptomsApi } from "../../features/symptoms/api";
import { visitsApi } from "../../features/visits/api";
import type { RequestCheck } from "../../features/visits/types";
import { ApiClient } from "./client";
import { isApiError } from "./errors";
import { ownAddressFetch } from "./live-support";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const run = url ? describe : describe.skip;

const client = () => new ApiClient({ baseUrl: url!, tokens: memoryTokenStore(null), fetchImpl: ownAddressFetch() });

async function newPatient(label: string, stamp: number) {
  const api = client();
  await api.adoptTokens(
    await signUp(
      api,
      buildSignupPayload({
        ...EMPTY_SIGNUP,
        full_name: `phase0-test-Mobile Visit ${label} Test`,
        email: `phase0-test-mobilevisit${label}-${stamp}@example.com`,
        phone: `09${label === "a" ? 3 : 4}${String(stamp).slice(-8)}`,
        password: "longenough1",
        confirm_password: "longenough1",
        cnic: `35202-${label === "a" ? "5555555" : "6666666"}-1`,
        date_of_birth: "1993-04-05",
        gender: "female",
      }),
    ),
  );
  return api;
}

const PLACE = { latitude: 33.6844, longitude: 73.0479, accuracy_m: 40, source: "device" as const };

async function failure(call: Promise<unknown>) {
  try {
    await call;
  } catch (error) {
    if (isApiError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

run("symptoms and home visits against the real backend", () => {
  const stamp = Date.now();
  let patient: ApiClient;
  let other: ApiClient;
  let answers: Record<string, boolean> = {};

  beforeAll(async () => {
    patient = await newPatient("a", stamp);
    other = await newPatient("b", stamp);
  });

  it("answers a red flag with the emergency notice and no doctors, from the first words", async () => {
    const result = await symptomsApi.check(patient, "I have crushing chest pain and cannot breathe");
    expect(result.emergency).toBe(true);
    expect(result.emergency_notice).toMatch(/1122/);
    expect(result.suggestions).toEqual([]);
  });

  it("suggests a kind of doctor for an ordinary complaint, never an emergency", async () => {
    const result = await symptomsApi.check(patient, "a sore throat and a mild cough for two days");
    expect(result.emergency).toBe(false);
    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions[0].specialty).toEqual(expect.any(String));
    expect(result.advisory).toMatch(/not a diagnosis/i);
  });

  it("refuses text that is too short", async () => {
    expect((await failure(symptomsApi.check(patient, "x"))).status).toBe(422);
  });

  it("gives the safety questions with the 1122 notice", async () => {
    const list = await visitsApi.checklist(patient);
    expect(list.notice).toMatch(/1122/);
    expect(list.questions.length).toBeGreaterThan(0);
    answers = Object.fromEntries(list.questions.map((q) => [q.id, false]));
  });

  it("stops at a yes on a safety question: emergency notice, nothing saved", async () => {
    const [first, ...rest] = Object.keys(answers);
    const check: RequestCheck = {
      reason: "Fever and body ache for two days",
      checklist: { [first]: true, ...Object.fromEntries(rest.map((id) => [id, false])) },
      location: PLACE,
    };
    const outcome = await visitsApi.search(patient, check);
    expect(outcome.outcome).toBe("emergency");
    expect(outcome.doctors).toEqual([]);
    const created = await visitsApi.create(patient, {
      ...check,
      mode: "auto",
      phone: "03001234567",
      address_text: "House 4, F-7",
    });
    expect(created.outcome).toBe("emergency");
    expect(created.visit).toBeNull();
    expect((await visitsApi.list(patient, 0)).total).toBe(0);
  });

  it("stops at a red flag written in the reason", async () => {
    const outcome = await visitsApi.search(patient, {
      reason: "severe chest pain since the morning",
      checklist: answers,
      location: PLACE,
    });
    expect(outcome.outcome).toBe("emergency");
    expect(outcome.red_flags.length).toBeGreaterThan(0);
  });

  it("refuses an unanswered question and impossible coordinates", async () => {
    const incomplete = await failure(
      visitsApi.search(patient, { reason: "Fever and body ache", checklist: {}, location: PLACE }),
    );
    expect(incomplete.status).toBe(422);
    const farOff = await failure(
      visitsApi.search(patient, {
        reason: "Fever and body ache",
        checklist: answers,
        location: { ...PLACE, latitude: 120 },
      }),
    );
    expect(farOff.status).toBe(422);
  });

  it("keeps a request to its owner and ends it when cancelled", async () => {
    const outcome = await visitsApi.create(patient, {
      reason: "Fever and body ache for two days",
      checklist: answers,
      location: PLACE,
      mode: "auto",
      phone: "03001234567",
      address_text: "House 4, Street 9, F-7, Islamabad",
    });
    expect(outcome.outcome).toBe("created");
    const visit = outcome.visit!;
    expect(visit.address_text).toBe("House 4, Street 9, F-7, Islamabad");
    expect(visit).not.toHaveProperty("latitude");
    expect(visit).not.toHaveProperty("phone");

    expect((await failure(visitsApi.one(other, visit.id))).status).toBe(404);
    expect((await failure(visitsApi.cancel(other, visit.id))).status).toBe(404);

    const mine = await visitsApi.list(patient, 0);
    expect(mine.items.map((v) => v.id)).toContain(visit.id);

    const live = await visitsApi.one(patient, visit.id);
    if (["offered", "accepted", "en_route"].includes(live.status)) {
      const cancelled = await visitsApi.cancel(patient, visit.id);
      expect(cancelled.status).toBe("cancelled");
    }
  });

  it("lists nothing from before home visits for a new patient", async () => {
    expect(await visitsApi.legacy(patient)).toEqual([]);
  });
  it("lists real clinics near the patient, nearest first, with no PMDC, verified or request field", async () => {
    const first = await visitsApi.clinics(patient, PLACE, { offset: 0 });
    expect(first.source).toBe("Google Maps listing (unverified)");
    expect(first.notice.toLowerCase()).toContain("call them directly");
    // The list may be empty on a database that has not been imported; the rules below hold either way.
    const distances = first.items.map((c) => c.distance_km);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    const keys = new Set([...Object.keys(first), ...first.items.flatMap((c) => Object.keys(c))]);
    expect([...keys].filter((k) => /pmdc|verified|doctor_id|request|offer|fee|book|appointment/.test(k))).toEqual([]);
    if (first.total > 0 && first.specialties.length > 0) {
      const group = first.specialties[0].key;
      const filtered = await visitsApi.clinics(patient, PLACE, { offset: 0, specialty: group });
      expect(filtered.items.every((c) => c.specialty === group)).toBe(true);
    }
    expect((await failure(visitsApi.clinics(patient, PLACE, { offset: 0, specialty: "not-a-group" }))).status).toBe(
      400,
    );
  });

  it("refuses a clinic id as a request target (it is not a doctor) and saves nothing", async () => {
    const list = await visitsApi.clinics(patient, PLACE, { offset: 0 });
    const id = list.items[0]?.id ?? 999999;
    const refused = await failure(
      visitsApi.create(patient, {
        reason: "mild fever and a cold for two days",
        checklist: answers,
        location: PLACE,
        mode: "choose",
        doctor_id: id,
        phone: "0300 1234567",
        address_text: "House 12, Street 4, F-10/2, Islamabad",
      }),
    );
    expect(refused.status).toBe(422);
  });
});
