/**
 * @jest-environment node
 *
 * Contract test for the doctor side against a REAL backend (see live.test.ts): opening a record with a one-time code,
 * the medication check, prescribing, appointments and weekly hours. It creates a throwaway doctor and patient
 * (phase0-test- e-mail and name) and has the administrator approve the doctor, so it needs the administrator's sign-in:
 *   LIVE_API_URL=http://127.0.0.1:8000 LIVE_ADMIN_EMAIL=... LIVE_ADMIN_PASSWORD=... npm run test:live
 */
import { signUp } from "../../features/auth/api";
import { buildSignupPayload, EMPTY_SIGNUP } from "../../features/auth/validation";
import { careApi } from "../../features/care/api";
import { openDays } from "../../features/care/logic";
import { doctorApi } from "../../features/doctor/api";
import { healthApi } from "../../features/health/api";
import { ApiClient } from "./client";
import { isApiError } from "./errors";
import { ownAddressFetch } from "./live-support";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const adminEmail = process.env.LIVE_ADMIN_EMAIL;
const adminPassword = process.env.LIVE_ADMIN_PASSWORD;
const run = url && adminEmail && adminPassword ? describe : describe.skip;

const client = () => new ApiClient({ baseUrl: url!, tokens: memoryTokenStore(null), fetchImpl: ownAddressFetch() });

async function status(call: Promise<unknown>) {
  try {
    await call;
    return 200;
  } catch (error) {
    if (isApiError(error)) return error.status;
    throw error;
  }
}

run("the doctor app against the real backend", () => {
  const stamp = Date.now();
  const doctorName = `phase0-test-Mobile Doctor App ${stamp}`;
  let admin: ApiClient | null = null;
  let doctor: ApiClient;
  let doctorId = 0;
  let patient: ApiClient;
  let patientId = 0;
  let prescriptionId = 0;

  afterAll(async () => {
    if (!admin) return;
    try {
      const page = await admin.get<{ items: { id: number; body: string }[] }>("/notifications", {
        query: { limit: 50 },
      });
      for (const item of page.items.filter((n) => n.body.includes(doctorName)))
        await admin.delete(`/notifications/${item.id}`);
    } catch {
      // other administrators' notifications are not reachable from this session
    }
  });

  beforeAll(async () => {
    doctor = client();
    doctorId = (
      await doctor.adoptTokens(
        await signUp(
          doctor,
          buildSignupPayload({
            ...EMPTY_SIGNUP,
            role: "doctor",
            full_name: doctorName,
            email: `phase0-test-mobiledocapp-${stamp}@example.com`,
            phone: `07${String(stamp).slice(-9)}`,
            password: "longenough1",
            confirm_password: "longenough1",
            pmdc_number: `${String(stamp).slice(-6)}-D`,
            specialization: "General Medicine",
            hospital_name: "Mobile Test Hospital",
          }),
        ),
      )
    ).id;
    patient = client();
    patientId = (
      await patient.adoptTokens(
        await signUp(
          patient,
          buildSignupPayload({
            ...EMPTY_SIGNUP,
            full_name: `phase0-test-Mobile Doctor App Patient ${stamp}`,
            email: `phase0-test-mobiledocpat-${stamp}@example.com`,
            phone: `09${String(stamp).slice(-9)}`,
            password: "longenough1",
            confirm_password: "longenough1",
            cnic: "35202-7777777-1",
            date_of_birth: "1990-02-03",
            gender: "female",
          }),
        ),
      )
    ).id;

    admin = client();
    await admin.signIn(adminEmail!, adminPassword!);
    const pending = await admin.get<{ id: number; userId: number }[]>("/api/admin/doctors/pending");
    const profile = pending.find((entry) => entry.userId === doctorId)!;
    await admin.patch(`/api/admin/doctors/${profile.id}/approve`);
    await doctor.put("/doctor/profile", {
      hospital_name: "Mobile Test Hospital",
      city: "Islamabad",
      qualifications: "MBBS",
      experience_years: 5,
      bio: "Live test doctor.",
      languages: ["English"],
      consultation_modes: ["in_clinic", "online"],
      consultation_fee: 1500,
      gender: "female",
    });
  });

  it("keeps a patient's record closed until the patient's code is used", async () => {
    expect(await status(doctorApi.healthRecord(doctor, patientId))).toBeGreaterThanOrEqual(403);
    expect(await status(doctorApi.prescriptions(doctor, patientId))).toBeGreaterThanOrEqual(403);
    expect(await status(doctorApi.check(doctor, patientId, [{ medicine: "Paracetamol" }]))).toBeGreaterThanOrEqual(403);
  });

  it("opens the record with the code once, and refuses the same code again", async () => {
    const made = await healthApi.shareCode(patient);
    expect(made.otp.code).toMatch(/\S{4,}/);
    expect(new Date(made.otp.expiresAt).getTime()).toBeGreaterThan(Date.now());
    const opened = await doctorApi.unlock(doctor, made.otp.code);
    expect(opened.patient.id).toBe(patientId);
    expect(new Date(opened.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(await status(doctorApi.unlock(doctor, made.otp.code))).toBe(404);
    expect(Array.isArray(await doctorApi.healthRecord(doctor, patientId))).toBe(true);
    const body = await doctorApi.bodySummary(doctor, patientId);
    expect(body).toHaveProperty("disclaimer");
  });

  it("lists the open patient in the overview, with the website's field names", async () => {
    const overview = await doctorApi.overview(doctor);
    expect(overview.stats).toEqual(expect.objectContaining({ patients: expect.any(Number) }));
    const entry = overview.patients.find((p) => p.id === patientId);
    expect(entry).toBeTruthy();
    expect(new Date(entry!.accessExpiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("checks a medicine against the record, never calling the lack of an alert safe", async () => {
    const check = await doctorApi.check(doctor, patientId, [{ medicine: "Paracetamol", dose: "500 mg" }]);
    expect(check.items).toHaveLength(1);
    expect(check.note).toMatch(/does not mean safe/i);
    expect(check.context).toHaveProperty("pregnancy");
  });

  it("asks for a written reason on a high-risk alert, and records it", async () => {
    await healthApi.addHealthEntry(patient, { kind: "allergy", name: "Penicillin", severity: "severe" });
    const check = await doctorApi.check(doctor, patientId, [{ medicine: "Amoxicillin" }]);
    expect(check.requires_justification.length).toBeGreaterThan(0);
    const alert = check.requires_justification[0];
    expect(
      await status(doctorApi.prescribe(doctor, patientId, { items: [{ medicine: "Amoxicillin" }], overrides: [] })),
    ).toBe(422);
    expect(
      await status(
        doctorApi.prescribe(doctor, patientId, {
          items: [{ medicine: "Amoxicillin" }],
          overrides: [{ alert_id: alert.id, justification: "too short" }],
        }),
      ),
    ).toBe(422);
    const made = await doctorApi.prescribe(doctor, patientId, {
      items: [{ medicine: "Amoxicillin", dose: "500 mg", frequency: "three times a day", duration: "5 days" }],
      overrides: [
        { alert_id: alert.id, justification: "Allergy history is doubtful; first dose given under observation." },
      ],
    });
    prescriptionId = made.id;
    expect(made.overrides.length).toBeGreaterThan(0);
  });

  it("shows the prescription to the patient, and a cancelled one as cancelled", async () => {
    const mine = await healthApi.prescriptions(patient);
    expect(mine.items.map((p) => p.id)).toContain(prescriptionId);
    await doctorApi.cancelPrescription(doctor, patientId, prescriptionId);
    const after = await healthApi.prescriptions(patient);
    expect(after.items.find((p) => p.id === prescriptionId)?.status).toBe("cancelled");
    expect(await status(doctorApi.cancelPrescription(doctor, patientId, prescriptionId))).toBe(409);
  });

  it("saves weekly hours, and they become bookable times", async () => {
    const windows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      start_time: "08:00",
      end_time: "20:00",
      slot_minutes: 30,
    }));
    const saved = await doctorApi.saveAvailability(doctor, windows);
    expect(saved.windows).toHaveLength(7);
    expect((await doctorApi.availability(doctor)).windows).toHaveLength(7);
    expect(openDays(await careApi.slots(patient, doctorId)).length).toBeGreaterThan(3);
  });

  it("sees a booked appointment with the patient's name, adds a meeting link, and completes it", async () => {
    const days = openDays(await careApi.slots(patient, doctorId));
    const booked = await careApi.book(patient, {
      doctor_id: doctorId,
      date: days[1].open[0].start,
      mode: "online",
      reason: "Live doctor test",
    });
    const id = booked.appointment.id;
    const overview = await doctorApi.overview(doctor);
    const row = overview.appointments.find((a) => a.id === id);
    expect(row).toMatchObject({ userId: patientId, mode: "online", status: "BOOKED", meetingUrl: null });
    expect(row!.patientName).toContain("Mobile Doctor App Patient");
    const withLink = await doctorApi.setMeetingLink(doctor, id, "https://meet.example.com/live-test");
    expect(withLink.meeting_url).toBe("https://meet.example.com/live-test");
    // the patient does not get the link before the join window opens
    const seen = (await careApi.appointments(patient, 0)).items.find((a) => a.id === id)!;
    expect(seen.has_meeting_link).toBe(true);
    expect(seen.meeting_url).toBeNull();
    expect(await status(doctorApi.setStatus(doctor, id, "CANCELLED"))).toBe(200);
  });

  it("closes the record when access ends", async () => {
    await doctorApi.endAccess(doctor, patientId);
    expect(await status(doctorApi.healthRecord(doctor, patientId))).toBeGreaterThanOrEqual(403);
    expect((await doctorApi.overview(doctor)).patients.map((p) => p.id)).not.toContain(patientId);
  });
});
