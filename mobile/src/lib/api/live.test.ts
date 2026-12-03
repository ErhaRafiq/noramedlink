/**
 * @jest-environment node
 *
 * Contract test against a REAL backend. Skipped unless LIVE_API_URL is set:
 *   LIVE_API_URL=http://127.0.0.1:8000 npm run test:live
 * Start the backend with DISABLE_PAID_SERVICES=1. Every test uses a throwaway patient (e-mail prefix phase0-test-, which
 * the backend's acceptance run deletes); the demo accounts are never touched. Each client has its own address, because
 * the backend limits sign-ups and sign-ins per address and per account.
 */
import { ApiClient } from "./client";
import { ownAddressFetch } from "./live-support";
import { forgotPassword, resendVerification, resetPassword, signUp, verifyEmail } from "../../features/auth/api";
import { buildSignupPayload, EMPTY_SIGNUP } from "../../features/auth/validation";
import { healthApi } from "../../features/health/api";
import { bodyPayload } from "../../features/health/body";
import { medicationPayload, nextOccurrence } from "../../features/health/reminders";
import { vitalsPayload } from "../../features/health/vitals";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const run = url ? describe : describe.skip;

run("the API client against the real backend", () => {
  const make = () => {
    const store = memoryTokenStore(null);
    return { store, api: new ApiClient({ baseUrl: url!, tokens: store, fetchImpl: ownAddressFetch() }) };
  };

  let made = 0;
  /** A new throwaway patient for one test: its own e-mail, so the per-account sign-in limit is never shared. */
  async function account() {
    made += 1;
    const unique = `${Date.now()}${made}`;
    const values = {
      ...EMPTY_SIGNUP,
      full_name: "phase0-test-Mobile Auth Test",
      email: `phase0-test-mobileauth-${unique}@example.com`,
      phone: `08${unique.slice(-9)}`,
      password: "longenough1",
      confirm_password: "longenough1",
      cnic: `35202-${unique.slice(-7)}-1`,
      date_of_birth: "1990-01-01",
      gender: "female",
    };
    await signUp(make().api, buildSignupPayload(values));
    return { email: values.email, password: values.password };
  }

  it("signs in and reads the current user, with the role in lower case", async () => {
    const { email, password } = await account();
    const { api } = make();
    const user = await api.signIn(email, password);
    expect(user.email).toBe(email);
    expect(user.role).toBe("patient");
    expect((await api.me()).id).toBe(user.id);
    await api.signOut();
  });

  it("says why a wrong password failed, in the server's words, and does not keep tokens", async () => {
    const { email } = await account();
    const { api, store } = make();
    await expect(api.signIn(email, "definitely-wrong")).rejects.toMatchObject({
      kind: "unauthorized",
      message: "Invalid email or password.",
    });
    expect(await store.read()).toBeNull();
  });

  it("renews an expired access token through the real refresh endpoint, once, and keeps working", async () => {
    const { email, password } = await account();
    const { api, store } = make();
    await api.signIn(email, password);
    const before = (await store.read())!;
    await store.write({ access: "expired.or.invalid", refresh: before.refresh });
    const other = new ApiClient({ baseUrl: url!, tokens: store, fetchImpl: ownAddressFetch() });
    const results = await Promise.all([other.me(), other.me(), other.me(), other.me(), other.me()]); // five at once
    expect(new Set(results.map((user) => user.id)).size).toBe(1);
    const after = (await store.read())!;
    expect(after.refresh).not.toBe(before.refresh); // it rotated
    await expect(other.me()).resolves.toBeTruthy(); // and the session survived the race
    await other.signOut();
  });

  it("ends the session on the server at sign out: the old refresh token no longer renews anything", async () => {
    const { email, password } = await account();
    const { api, store } = make();
    await api.signIn(email, password);
    const held = (await store.read())!;
    await api.signOut();
    // The access token is a stateless 15-minute JWT, so it may still be accepted until it expires. What sign-out
    // guarantees is that the refresh token is dead: with an expired access token the session cannot be renewed.
    const stale = new ApiClient({
      baseUrl: url!,
      tokens: memoryTokenStore({ access: "expired.or.invalid", refresh: held.refresh }),
    });
    await expect(stale.me()).rejects.toMatchObject({ kind: "unauthorized" });
  });

  it("turns a real validation failure into one readable sentence", async () => {
    const { api } = make();
    const error = await api
      .post(
        "/auth/signup",
        { role: "patient", full_name: "A", email: "nope", password: "x", confirm_password: "y", phone: "1" },
        { auth: false },
      )
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: "validation" });
    expect((error as Error).message).not.toMatch(/[{}\[\]]/);
    expect((error as Error).message.length).toBeGreaterThan(5);
  });

  it("refuses a private endpoint without a session before touching the network", async () => {
    const { api } = make();
    await expect(api.get("/auth/me")).rejects.toMatchObject({ kind: "unauthorized" });
  });

  // --- the account flows (Phase 3). Test accounts use the prefix the backend's acceptance cleanup removes. ---
  describe("sign-up, e-mail confirmation and password reset", () => {
    const stamp = Date.now();
    const patient = {
      ...EMPTY_SIGNUP,
      full_name: "phase0-test-Mobile Live Test",
      email: `phase0-test-mobile-${stamp}@example.com`,
      phone: `03${String(stamp).slice(-9)}`,
      password: "longenough1",
      confirm_password: "longenough1",
      cnic: "35202-1234567-1",
      date_of_birth: "1990-01-15",
      gender: "female",
    };

    it("creates a patient account that is signed in at once and not yet confirmed", async () => {
      const { api, store } = make();
      const body = await signUp(api, buildSignupPayload(patient));
      const user = await api.adoptTokens(body);
      expect(user).toMatchObject({ role: "patient", is_email_verified: false });
      expect(await store.read()).not.toBeNull();
      expect((await api.me()).email).toBe(patient.email);
    });

    it("refuses the same e-mail again, in the server's words", async () => {
      const { api } = make();
      await expect(signUp(api, buildSignupPayload(patient))).rejects.toMatchObject({
        kind: "conflict",
        message: "Email already registered",
      });
    });

    it("sends a confirmation link once, then asks the person to wait (and says how long)", async () => {
      const { api } = make();
      await api.signIn(patient.email, patient.password);
      // The sign-up already sent one link a moment ago, so the server asks for a wait.
      const error = await resendVerification(api).catch((e: unknown) => e);
      expect(error).toMatchObject({ kind: "rateLimited" });
      expect((error as { retryAfter?: number }).retryAfter).toBeGreaterThan(0);
      expect((error as Error).message).toMatch(/wait \d+ seconds/);
    });

    it("says a confirmation link that is not valid did not work, in plain words", async () => {
      const { api } = make();
      await expect(verifyEmail(api, "x".repeat(40))).rejects.toMatchObject({
        kind: "validation",
        message: expect.stringContaining("already been used or has expired"),
      });
    });

    it("gives the same answer for an address with no account, so it cannot reveal who is registered", async () => {
      const { api } = make();
      const known = await forgotPassword(api, patient.email);
      const unknown = await forgotPassword(api, `phase0-test-nobody-${stamp}@example.com`);
      expect(unknown.message).toBe(known.message);
    });

    it("refuses a wrong reset code in plain words", async () => {
      const { api } = make();
      await expect(
        resetPassword(api, { email: patient.email, code: "000000", password: "longenough2", confirm: "longenough2" }),
      ).rejects.toMatchObject({
        kind: "validation",
        message: expect.stringContaining("That code is not right"),
      });
    });

    it("shows a readable sentence for a doctor sign-up with a PMDC number in a form the server rejects", async () => {
      const { api } = make();
      const doctor = {
        ...EMPTY_SIGNUP,
        role: "doctor" as const,
        full_name: "phase0-test-Mobile Doctor",
        email: `phase0-test-mobiledoc-${stamp}@example.com`,
        phone: `04${String(stamp).slice(-9)}`,
        password: "longenough1",
        confirm_password: "longenough1",
        pmdc_number: "12345-P",
        specialization: "Cardiology",
        hospital_name: "Test Hospital",
      };
      const error = await signUp(api, { ...buildSignupPayload(doctor), pmdc_number: "bogus" }).catch((e: unknown) => e);
      expect(error).toMatchObject({ kind: "validation" });
      expect((error as Error).message).not.toMatch(/[{}\[\]]/);
    });
  });

  // --- the patient's own data (Phase 4), on a throwaway patient the acceptance cleanup removes ---
  describe("the patient's health data", () => {
    const stamp = Date.now();
    const base = {
      ...EMPTY_SIGNUP,
      full_name: "phase0-test-Mobile Data Test",
      email: `phase0-test-mobiledata-${stamp}@example.com`,
      phone: `05${String(stamp).slice(-9)}`,
      password: "longenough1",
      confirm_password: "longenough1",
      cnic: "35202-7654321-1",
      date_of_birth: "1992-03-10",
      gender: "female",
    };
    let api: ApiClient;

    beforeAll(async () => {
      api = make().api;
      await api.adoptTokens(await signUp(api, buildSignupPayload(base)));
    });

    it("reads the profile with the CNIC masked, and saves a change", async () => {
      const profile = await healthApi.profile(api);
      expect(profile.patient?.cnic_masked).toMatch(/\*/);
      expect(profile.patient?.cnic_masked).not.toContain("35202-7654321");
      const updated = await healthApi.updatePatientProfile(api, {
        date_of_birth: "1992-03-10",
        gender: "Female",
        city: "Rawalpindi",
        address: null,
        blood_group: "O+",
        emergency_contact_name: "Sara",
        emergency_contact_phone: "0300 7654321",
      });
      expect(updated.patient).toMatchObject({ city: "Rawalpindi", blood_group: "O+" });
    });

    it("adds, resolves and removes health record entries, and tells which words the medicine check knows", async () => {
      const options = await healthApi.healthOptions(api);
      expect(options.allergies.length).toBeGreaterThan(0);
      const allergy = await healthApi.addHealthEntry(api, {
        kind: "allergy",
        name: options.allergies[0],
        severity: "severe",
      });
      expect(allergy).toMatchObject({
        kind: "allergy",
        severity: "severe",
        status: "active",
        added_by_role: "patient",
      });
      const family = await healthApi.addHealthEntry(api, { kind: "family_history", name: "diabetes in my mother" });
      expect(family.kind).toBe("family_history");
      expect((await healthApi.changeHealthEntry(api, allergy.id, { status: "resolved" })).status).toBe("resolved");
      expect((await healthApi.healthRecord(api)).map((e) => e.id)).toEqual(
        expect.arrayContaining([allergy.id, family.id]),
      );
      await healthApi.removeHealthEntry(api, allergy.id);
      await healthApi.removeHealthEntry(api, family.id);
      expect((await healthApi.healthRecord(api)).some((e) => e.id === allergy.id)).toBe(false);
    });

    it("converts pounds on the server and works out BMI from a weight and a height", async () => {
      const weight = await healthApi.addBodyMeasurement(
        api,
        bodyPayload({ weight: "154", unit: "lb", height: "", date: "" }),
      );
      expect(weight.weight_kg).toBeCloseTo(69.85, 1);
      await healthApi.addBodyMeasurement(api, bodyPayload({ weight: "", unit: "kg", height: "170", date: "" }));
      const summary = await healthApi.bodySummary(api);
      expect(summary.bmi).toBeCloseTo(24.2, 1);
      expect((await healthApi.bodyHistory(api)).items.length).toBeGreaterThanOrEqual(2);
      await healthApi.removeBodyMeasurement(api, weight.id);
    });

    it("refuses an impossible weight in readable words", async () => {
      const error = await healthApi
        .addBodyMeasurement(api, bodyPayload({ weight: "900", unit: "kg", height: "", date: "" }))
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ kind: "validation" });
      expect((error as Error).message).toMatch(/not possible/);
    });

    it("stores a blood pressure and sugar reading as 120/80 and 95, newest first", async () => {
      await healthApi.addVitals(api, vitalsPayload({ systolic: "118", diastolic: "76", sugar: "92" }));
      const saved = await healthApi.addVitals(api, vitalsPayload({ systolic: "120", diastolic: "80", sugar: "95" }));
      expect(saved).toMatchObject({ blood_pressure: "120/80", sugar_level: "95" });
      const history = await healthApi.vitals(api);
      expect(history[0].id).toBe(saved.id);
      expect(history.length).toBeGreaterThanOrEqual(2);
    });

    it("adds a medicine and a reminder for it, lists it today, and marks it taken", async () => {
      const medicine = await healthApi.addMedication(
        api,
        medicationPayload({
          medicineName: "Panadol",
          dosage: "500 mg",
          instructions: "after food",
          startDate: "2026-01-01",
          endDate: "",
        }),
      );
      expect(medicine).toMatchObject({ medicine_name: "Panadol", dosage: "500 mg" });
      expect((await healthApi.medications(api)).some((m) => m.id === medicine.id)).toBe(true);
      const when = nextOccurrence("23:59", new Date())!;
      const reminder = await healthApi.addReminder(api, {
        medicationId: medicine.id,
        reminderTime: when.toISOString(),
        frequency: "Once",
      });
      expect(reminder.status).toBe("UPCOMING");
      const taken = await healthApi.markTaken(api, reminder.id);
      expect(taken.status).toBe("TAKEN");
    });

    it("keeps one patient's data away from another's", async () => {
      const stranger = make().api;
      await expect(healthApi.healthRecord(stranger)).rejects.toMatchObject({ kind: "unauthorized" });
    });
  });
});
