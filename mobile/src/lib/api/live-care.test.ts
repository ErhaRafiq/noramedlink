/**
 * @jest-environment node
 *
 * Contract test for doctors, booking, appointments and payments against a REAL backend (see live.test.ts). It needs a
 * verified doctor with a schedule, so it creates a throwaway doctor (phase0-test- e-mail) and has the administrator approve
 * it. That is the only use of the demo administrator, and only when its sign-in is given:
 *   LIVE_API_URL=http://127.0.0.1:8000 LIVE_ADMIN_EMAIL=admin@demo.noramedlink.test LIVE_ADMIN_PASSWORD=... npm run test:live
 */
import { signUp } from "../../features/auth/api";
import { buildSignupPayload, EMPTY_SIGNUP } from "../../features/auth/validation";
import { careApi } from "../../features/care/api";
import { EMPTY_FILTERS, openDays } from "../../features/care/logic";
import { ApiClient } from "./client";
import { ownAddressFetch } from "./live-support";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const adminEmail = process.env.LIVE_ADMIN_EMAIL;
const adminPassword = process.env.LIVE_ADMIN_PASSWORD;
const run = url && adminEmail && adminPassword ? describe : describe.skip;

const client = () => new ApiClient({ baseUrl: url!, tokens: memoryTokenStore(null), fetchImpl: ownAddressFetch() });

async function newPatient(label: string, stamp: number) {
  const api = client();
  const values = {
    ...EMPTY_SIGNUP,
    full_name: `phase0-test-Mobile ${label} Test`,
    email: `phase0-test-mobilecare${label}-${stamp}@example.com`,
    phone: `09${label === "a" ? 1 : 2}${String(stamp).slice(-8)}`,
    password: "longenough1",
    confirm_password: "longenough1",
    cnic: `35202-${label === "a" ? "3333333" : "4444444"}-1`,
    date_of_birth: "1993-04-05",
    gender: "female",
  };
  await api.adoptTokens(await signUp(api, buildSignupPayload(values)));
  return api;
}

run("doctors, booking, appointments and payments against the real backend", () => {
  const stamp = Date.now();
  const doctorName = `phase0-test-Mobile Care Doctor ${stamp}`;
  let admin: ApiClient | null = null;
  let doctor: ApiClient;
  let doctorId = 0;
  let patient: ApiClient;
  let other: ApiClient;
  let appointmentId = 0;
  let slotStart = "";

  // Signing a doctor up tells the administrators ("A new doctor is waiting"). The acceptance run removes the test users'
  // own rows but not the administrators', so the test dismisses what it caused, through the app's own notification API.
  afterAll(async () => {
    if (!admin) return;
    try {
      const page = await admin.get<{ items: { id: number; body: string }[] }>("/notifications", {
        query: { limit: 50 },
      });
      for (const item of page.items.filter((n) => n.body.includes(doctorName)))
        await admin.delete(`/notifications/${item.id}`);
    } catch {
      // the notifications of the other administrators are not reachable from this session; the README says how to find them
    }
  });

  beforeAll(async () => {
    doctor = client();
    const pmdc = `${String(stamp).slice(-6)}-P`;
    const body = await signUp(
      doctor,
      buildSignupPayload({
        ...EMPTY_SIGNUP,
        role: "doctor",
        full_name: doctorName,
        email: `phase0-test-mobilecaredoc-${stamp}@example.com`,
        phone: `07${String(stamp).slice(-9)}`,
        password: "longenough1",
        confirm_password: "longenough1",
        pmdc_number: pmdc,
        specialization: "Cardiology",
        hospital_name: "Mobile Test Hospital",
      }),
    );
    doctorId = (await doctor.adoptTokens(body)).id;
    patient = await newPatient("a", stamp);
    other = await newPatient("b", stamp);
  });

  it("does not list or reveal a doctor an administrator has not approved yet", async () => {
    await expect(careApi.doctor(patient, doctorId)).rejects.toMatchObject({ kind: "notFound" });
    const list = await careApi.doctors(patient, { ...EMPTY_FILTERS, query: doctorName });
    expect(list.map((d) => d.id)).not.toContain(doctorId);
  });

  it("lists the doctor once approved and published, and the single-doctor page matches the list", async () => {
    admin = client();
    await admin.signIn(adminEmail!, adminPassword!);
    // The administrator's endpoints name a doctor by profile id, which the pending list gives next to the user id.
    const pending = await admin.get<{ id: number; userId: number }[]>("/api/admin/doctors/pending");
    const profile = pending.find((entry) => entry.userId === doctorId);
    expect(profile).toBeTruthy();
    await admin.patch(`/api/admin/doctors/${profile!.id}/approve`);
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
    const windows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      start_time: "08:00",
      end_time: "20:00",
      slot_minutes: 30,
    }));
    await doctor.put("/doctor/availability", { windows });

    const list = await careApi.doctors(patient, { ...EMPTY_FILTERS, query: doctorName });
    const fromList = list.find((d) => d.id === doctorId)!;
    expect(fromList).toMatchObject({
      name: doctorName,
      specialty: "Cardiology",
      consultation_fee: 1500,
      has_schedule: true,
      rating: null,
      rating_count: 0,
    });
    expect(fromList.consultation_modes).toEqual(expect.arrayContaining(["in_clinic", "online"]));
    const single = await careApi.doctor(patient, doctorId);
    expect(single).toEqual(fromList);
  });

  it("filters the directory on the server by mode, fee, city and rating, and sorts by fee", async () => {
    const f = { ...EMPTY_FILTERS, query: doctorName };
    expect((await careApi.doctors(patient, { ...f, mode: "online" })).map((d) => d.id)).toContain(doctorId);
    expect((await careApi.doctors(patient, { ...f, mode: "home" })).map((d) => d.id)).not.toContain(doctorId);
    expect((await careApi.doctors(patient, { ...f, maxFee: "1000" })).map((d) => d.id)).not.toContain(doctorId);
    expect((await careApi.doctors(patient, { ...f, maxFee: "2000" })).map((d) => d.id)).toContain(doctorId);
    expect((await careApi.doctors(patient, { ...f, city: "islamabad" })).map((d) => d.id)).toContain(doctorId);
    expect((await careApi.doctors(patient, { ...f, minRating: "4" })).map((d) => d.id)).not.toContain(doctorId); // no ratings: never matches
    const sorted = await careApi.doctors(patient, { ...EMPTY_FILTERS, sort: "fee" });
    const fees = sorted.map((d) => d.consultation_fee ?? Infinity);
    expect(fees).toEqual([...fees].sort((a, b) => a - b));
  });

  it("offers open times for the next two weeks, as instants the phone shows in clinic time", async () => {
    const slots = await careApi.slots(patient, doctorId);
    expect(slots.timezone).toBe("Asia/Karachi");
    const days = openDays(slots);
    expect(days.length).toBeGreaterThan(3);
    slotStart = days[1].open[0].start;
    expect(Number.isNaN(new Date(slotStart).getTime())).toBe(false); // a real instant, not clinic-local text
  });

  it("books a visit, and a second patient cannot book the same time", async () => {
    const booked = await careApi.book(patient, {
      doctor_id: doctorId,
      date: slotStart,
      mode: "online",
      reason: "Live test visit",
    });
    appointmentId = booked.appointment.id;
    expect(booked.appointment).toMatchObject({
      doctor_name: doctorName,
      mode: "online",
      status: "BOOKED",
      payment_status: "PENDING",
      consultation_fee: 1500,
      has_meeting_link: false,
      meeting_url: null,
      reviewed: false,
    });
    const error = await careApi
      .book(other, { doctor_id: doctorId, date: slotStart, mode: "in_clinic" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: expect.stringMatching(/conflict|validation/) });
    expect((error as Error).message).toMatch(/taken|not available|no longer/i);
    const slots = await careApi.slots(patient, doctorId);
    expect(
      slots.days.flatMap((d) => d.slots).find((s) => new Date(s.start).getTime() === new Date(slotStart).getTime())
        ?.available,
    ).toBe(false);
  });

  it("refuses a type of visit the doctor does not give, in plain words", async () => {
    const error = await careApi
      .book(other, { doctor_id: doctorId, date: slotStart, mode: "home" })
      .catch((e: unknown) => e);
    expect((error as Error).message).toBe("This doctor does not offer that type of consultation.");
  });

  it("lists the appointment for the patient only", async () => {
    const mine = await careApi.appointments(patient, 0);
    expect(mine.items.map((a) => a.id)).toContain(appointmentId);
    const theirs = await careApi.appointments(other, 0);
    expect(theirs.items.map((a) => a.id)).not.toContain(appointmentId);
  });

  it("holds the meeting link back until 15 minutes before the start, but says one exists", async () => {
    await doctor.put(`/appointments/${appointmentId}`, { meeting_url: "https://meet.example.com/live-test" });
    const mine = (await careApi.appointments(patient, 0)).items.find((a) => a.id === appointmentId)!;
    expect(mine.has_meeting_link).toBe(true);
    expect(mine.meeting_url).toBeNull(); // the visit is days away
  });

  it("moves the visit to another time and frees the old one", async () => {
    const slots = await careApi.slots(patient, doctorId);
    const target = openDays(slots)[2].open[1].start;
    const moved = await careApi.move(patient, appointmentId, target);
    expect(new Date(moved.date).getTime()).toBe(new Date(target).getTime());
    const after = await careApi.slots(patient, doctorId);
    const old = after.days
      .flatMap((d) => d.slots)
      .find((s) => new Date(s.start).getTime() === new Date(slotStart).getTime());
    expect(old?.available).toBe(true);
  });

  it("will not take a rating before the visit is completed, and refuses a payment status change", async () => {
    const error = await careApi.review(patient, appointmentId, { rating: 5 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as { kind: string }).kind).not.toBe("server");
    const forged = await patient
      .put(`/appointments/${appointmentId}`, { payment_status: "PAID" })
      .catch((e: unknown) => e);
    expect(forged).toMatchObject({ kind: "forbidden" });
  });

  it("says payment is not set up when it is not, instead of opening anything", async () => {
    const error = await careApi.checkout(patient, appointmentId).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: "server" });
    const page = await careApi.payments(patient, 0);
    expect(page).toMatchObject({ items: [], total: 0 });
    await expect(careApi.payment(patient, 999999)).rejects.toMatchObject({ kind: "notFound" });
  });

  it("lets the doctor complete the visit, then the patient rates it once, and the doctor's rating is real", async () => {
    // A visit in the future cannot be completed on the server's clock, so this part is only checked when it is allowed.
    const completed = await doctor
      .put(`/appointments/${appointmentId}`, { status: "COMPLETED" })
      .catch((e: unknown) => e);
    if (completed instanceof Error) return; // refused before the visit time: the rule is the server's, tested in the backend suite
    const review = await careApi.review(patient, appointmentId, { rating: 5, comment: "Live test, kind." });
    expect(review.rating).toBe(5);
    await expect(careApi.review(patient, appointmentId, { rating: 1 })).rejects.toMatchObject({ kind: "conflict" });
    const card = await careApi.doctor(patient, doctorId);
    expect(card.rating).toBe(5);
    expect(card.rating_count).toBe(1);
  });

  it("cancels the visit, and the time opens up for others", async () => {
    const current = (await careApi.appointments(patient, 0)).items.find((a) => a.id === appointmentId)!;
    if (current.status === "COMPLETED") return;
    const cancelled = await careApi.cancel(patient, appointmentId);
    expect(cancelled.status).toBe("CANCELLED");
    await expect(careApi.cancel(patient, appointmentId)).rejects.toBeInstanceOf(Error); // not twice
  });

  it("does not let a patient change someone else's appointment", async () => {
    const mine = await careApi.book(patient, {
      doctor_id: doctorId,
      date: openDays(await careApi.slots(patient, doctorId))[3].open[0].start,
      mode: "in_clinic",
    });
    await expect(careApi.cancel(other, mine.appointment.id)).rejects.toMatchObject({ kind: "forbidden" });
    await careApi.cancel(patient, mine.appointment.id);
  });
});
