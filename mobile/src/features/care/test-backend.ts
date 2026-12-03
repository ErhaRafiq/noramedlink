import type { ExtraRoutes } from "@/features/health/test-backend";
import type { Answer } from "@/test-utils";
import { clinicDayKey } from "./time";
import type { Appointment, Doctor, Payment, Review } from "./types";

export function aDoctor(over: Partial<Doctor> = {}): Doctor {
  return {
    id: 10,
    doctor_id: 10,
    name: "Dr. Ayesha Khan",
    specialty: "Cardiologist",
    location: "City Hospital",
    rating: 4.5,
    rating_count: 8,
    available_today: true,
    next_available: new Date(Date.now() + 26 * 3600_000).toISOString(),
    has_schedule: true,
    consultation_fee: 2500,
    qualifications: "MBBS, FCPS",
    experience_years: 12,
    bio: "Heart specialist.",
    city: "Islamabad",
    languages: ["Urdu", "English"],
    consultation_modes: ["in_clinic", "online"],
    pmdc_verified: true,
    pmdc_checked_at: "2026-09-16T13:04:00+05:00",
    gender: "female",
    home_visit_fee: null,
    is_demo: false,
    ...over,
  };
}

export function anAppointment(over: Partial<Appointment> = {}): Appointment {
  return {
    id: 100,
    user_id: 7,
    doctor_id: 10,
    doctor_name: "Dr. Ayesha Khan",
    date: new Date(Date.now() + 48 * 3600_000).toISOString(),
    duration_minutes: 30,
    mode: "in_clinic",
    status: "BOOKED",
    payment_status: "PENDING",
    notes: null,
    specialty: "Cardiologist",
    reason: null,
    meeting_url: null,
    has_meeting_link: false,
    consultation_fee: 2500,
    reviewed: false,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

export function aPayment(over: Partial<Payment> = {}): Payment {
  return {
    id: 900,
    user_id: 7,
    appointment_id: 100,
    amount: 2500,
    currency: "PKR",
    method: "card",
    purpose: "Consultation with Dr. Ayesha Khan",
    status: "PAID",
    reference: "NML-ABC123",
    invoice_number: "INV-ABC123",
    paid_at: "2026-12-01T10:00:00Z",
    refunded_at: null,
    created_at: "2026-12-01T09:59:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...over,
  };
}

export type CareData = {
  doctors: Doctor[];
  reviews: Record<number, Review[]>;
  appointments: Appointment[];
  payments: Payment[];
  /** Start times (ISO) that are already taken, per doctor. */
  taken: Record<number, string[]>;
  /** What the payment becomes after the person has been to Stripe's page, in the order it is asked for. */
  paymentAnswers: string[];
  failing: string[];
  limited: string[];
  /** A message to answer the next booking with as a 409 (the time was just taken). */
  bookingConflict: string | null;
};

export function emptyCare(): CareData {
  return {
    doctors: [],
    reviews: {},
    appointments: [],
    payments: [],
    taken: {},
    paymentAnswers: ["PAID"],
    failing: [],
    limited: [],
    bookingConflict: null,
  };
}

const MORNING = [9, 9.5, 10];

/** Three open times a day for the next 14 clinic days, each as the real instant (clinic time is UTC+5). */
export function slotsFor(data: CareData, doctorId: number) {
  const days = Array.from({ length: 14 }, (_, i) => {
    const key = clinicDayKey(new Date(Date.now() + (i + 1) * 24 * 3600_000));
    const slots = MORNING.map((hour) => {
      const start = new Date(`${key}T00:00:00+05:00`).getTime() + hour * 3600_000;
      const iso = new Date(start).toISOString();
      return {
        start: iso,
        end: new Date(start + 30 * 60_000).toISOString(),
        available: !(data.taken[doctorId] ?? []).includes(iso),
      };
    });
    return { day: key, slots };
  });
  return { timezone: "Asia/Karachi", days };
}

export function careRoutes(data: CareData) {
  const booked: Record<string, unknown>[] = [];
  const checkouts: number[] = [];
  let nextId = 700;
  let answers = [...data.paymentAnswers];

  const extra: ExtraRoutes = (method, path, body, query) => {
    const care = path.startsWith("/appointments") || path.startsWith("/payments");
    if (!care) return null;
    if (data.failing.includes(path)) return { status: 500, body: { detail: "boom" } } as Answer;
    if (data.limited.includes(path))
      return { status: 429, body: { detail: "Too many requests. Try again in 30 seconds." } };
    const ok = (b: unknown, status = 200): Answer => ({ status, body: b });
    const b = (body ?? {}) as Record<string, unknown>;

    if (path === "/appointments/doctors" && method === "GET") {
      const q = (query.get("query") ?? "").toLowerCase();
      let list = data.doctors
        .filter(
          (d) =>
            !q || [d.name, d.specialty, d.location, d.qualifications ?? ""].some((t) => t.toLowerCase().includes(q)),
        )
        .filter((d) => !query.get("specialty") || d.specialty === query.get("specialty"))
        .filter((d) => !query.get("city") || (d.city ?? "").toLowerCase().includes(query.get("city")!.toLowerCase()))
        .filter((d) => !query.get("mode") || (d.consultation_modes as string[]).includes(query.get("mode")!))
        .filter((d) => query.get("available_today") !== "true" || d.available_today)
        .filter((d) => !query.get("max_fee") || (d.consultation_fee ?? Infinity) <= Number(query.get("max_fee")))
        .filter((d) => !query.get("min_rating") || (d.rating ?? 0) >= Number(query.get("min_rating")))
        .filter((d) => query.get("pmdc_verified") !== "true" || d.pmdc_verified)
        .filter((d) => !query.get("gender") || d.gender === query.get("gender"));
      const sort = query.get("sort") ?? "soonest";
      if (sort === "fee") list = [...list].sort((a, c) => (a.consultation_fee ?? 1e9) - (c.consultation_fee ?? 1e9));
      if (sort === "rating") list = [...list].sort((a, c) => (c.rating ?? 0) - (a.rating ?? 0));
      if (sort === "name") list = [...list].sort((a, c) => a.name.localeCompare(c.name));
      return ok(list);
    }
    const doctor = /^\/appointments\/doctors\/(\d+)$/.exec(path);
    if (doctor) {
      const found = data.doctors.find((d) => d.id === Number(doctor[1]));
      return found ? ok(found) : { status: 404, body: { detail: "Doctor not found." } };
    }
    const slots = /^\/appointments\/doctors\/(\d+)\/slots$/.exec(path);
    if (slots) return ok(slotsFor(data, Number(slots[1])));
    const reviews = /^\/appointments\/doctors\/(\d+)\/reviews$/.exec(path);
    if (reviews) return ok(data.reviews[Number(reviews[1])] ?? []);

    if (path === "/appointments" && method === "GET") {
      const limit = Number(query.get("limit") ?? 20);
      const offset = Number(query.get("offset") ?? 0);
      const sorted = [...data.appointments].sort((a, c) => +new Date(c.date) - +new Date(a.date));
      return ok({ items: sorted.slice(offset, offset + limit), total: sorted.length, limit, offset });
    }
    if (path === "/appointments" && method === "POST") {
      booked.push(b);
      if (data.bookingConflict) return { status: 409, body: { detail: data.bookingConflict } };
      const target = data.doctors.find((d) => d.id === Number(b.doctor_id));
      if (!target) return { status: 404, body: { detail: "Doctor not found." } };
      if (!(target.consultation_modes as string[]).includes(String(b.mode)))
        return { status: 422, body: { detail: "This doctor does not offer that type of consultation." } };
      const created = anAppointment({
        id: nextId++,
        doctor_id: target.id,
        doctor_name: target.name,
        date: String(b.date),
        mode: String(b.mode),
        reason: (b.reason as string) ?? null,
        consultation_fee: target.consultation_fee,
        has_meeting_link: false,
      });
      data.appointments.push(created);
      data.taken[target.id] = [...(data.taken[target.id] ?? []), String(b.date)];
      return ok(
        {
          message: "Appointment booked successfully.",
          appointment: created,
          dashboard_access_granted: Boolean(b.patient_access_otp),
        },
        201,
      );
    }
    const one = /^\/appointments\/(\d+)$/.exec(path);
    if (one && method === "PUT") {
      const index = data.appointments.findIndex((a) => a.id === Number(one[1]));
      if (index < 0) return { status: 404, body: { detail: "Appointment not found." } };
      const current = data.appointments[index];
      if (b.date) {
        data.taken[current.doctor_id!] = (data.taken[current.doctor_id!] ?? [])
          .filter((t) => t !== current.date)
          .concat(String(b.date));
        data.appointments[index] = { ...current, date: String(b.date) };
      }
      if (b.status === "CANCELLED") data.appointments[index] = { ...current, status: "CANCELLED" };
      return ok(data.appointments[index]);
    }
    const review = /^\/appointments\/(\d+)\/review$/.exec(path);
    if (review) {
      const index = data.appointments.findIndex((a) => a.id === Number(review[1]));
      if (data.appointments[index].reviewed) return { status: 409, body: { detail: "This visit was already rated." } };
      data.appointments[index] = { ...data.appointments[index], reviewed: true };
      return ok({ rating: b.rating, comment: b.comment ?? null, created_at: "2026-12-02T00:00:00Z" }, 201);
    }

    if (path === "/payments" && method === "GET") {
      const limit = Number(query.get("limit") ?? 20);
      const offset = Number(query.get("offset") ?? 0);
      return ok({ items: data.payments.slice(offset, offset + limit), total: data.payments.length, limit, offset });
    }
    if (path === "/payments/checkout") {
      const appointmentId = Number(b.appointment_id);
      checkouts.push(appointmentId);
      const appointment = data.appointments.find((a) => a.id === appointmentId);
      if (!appointment) return { status: 404, body: { detail: "Appointment not found." } };
      answers = [...data.paymentAnswers];
      const payment = aPayment({
        id: nextId++,
        appointment_id: appointmentId,
        amount: appointment.consultation_fee ?? 0,
        status: "PENDING",
        paid_at: null,
        purpose: `Consultation with ${appointment.doctor_name}`,
      });
      data.payments.unshift(payment);
      return ok({ payment, checkout_url: `https://checkout.stripe.test/pay/${payment.id}` }, 201);
    }
    const pay = /^\/payments\/(\d+)$/.exec(path);
    if (pay) {
      const index = data.payments.findIndex((p) => p.id === Number(pay[1]));
      if (index < 0) return { status: 404, body: { detail: "Payment not found." } };
      if (data.payments[index].status === "PENDING" && answers.length > 0) {
        const next = answers.length > 1 ? answers.shift()! : answers[0];
        data.payments[index] = {
          ...data.payments[index],
          status: next,
          paid_at: next === "PAID" ? "2026-12-02T10:00:00Z" : null,
        };
        const linked = data.appointments.find((a) => a.id === data.payments[index].appointment_id);
        if (linked && next === "PAID") linked.payment_status = "PAID";
      }
      return ok(data.payments[index]);
    }
    return null;
  };

  return { extra, booked, checkouts };
}
