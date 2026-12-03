import {
  canRate,
  EMPTY_FILTERS,
  feeText,
  formatMoney,
  groupAppointments,
  isFiltered,
  isUpcoming,
  joinState,
  offersMode,
  openDays,
  paymentLine,
  paymentStatus,
  ratingText,
  statusLabel,
  waitForPayment,
} from "./logic";
import { clinicDateTime, clinicDayKey, clinicTime, relativeDay, whenText } from "./time";
import type { Appointment, Payment } from "./types";

const NOW = new Date("2026-12-02T10:00:00Z"); // 15:00 in Pakistan

function visit(over: Partial<Appointment> = {}): Appointment {
  return {
    id: 1,
    user_id: 7,
    doctor_id: 3,
    doctor_name: "Dr. A",
    date: "2026-12-03T05:00:00Z",
    duration_minutes: 30,
    mode: "in_clinic",
    status: "BOOKED",
    payment_status: "PENDING",
    notes: null,
    specialty: null,
    reason: null,
    meeting_url: null,
    has_meeting_link: false,
    consultation_fee: 2000,
    reviewed: false,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

describe("clinic time", () => {
  it("shows Pakistan time whatever the phone's zone is", () => {
    expect(clinicTime("2026-12-03T05:00:00Z")).toBe("10:00");
    expect(clinicDateTime("2026-12-03T05:00:00Z")).toBe("Thu 3 Dec, 10:00");
  });

  it("knows which clinic day a moment falls on, across midnight in Pakistan", () => {
    expect(clinicDayKey("2026-12-02T20:30:00Z")).toBe("2026-12-03"); // 01:30 the next morning there
    expect(clinicDayKey("2026-12-02T18:59:00Z")).toBe("2026-12-02");
  });

  it("says Today and Tomorrow, then the date", () => {
    expect(relativeDay("2026-12-02T16:00:00Z", NOW)).toBe("Today");
    expect(relativeDay("2026-12-03T05:00:00Z", NOW)).toBe("Tomorrow");
    expect(relativeDay("2026-12-10T05:00:00Z", NOW)).toBe("Thu 10 Dec");
    expect(whenText("2026-12-03T05:00:00Z", NOW)).toBe("Tomorrow, 10:00");
  });
});

describe("doctor directory", () => {
  it("says a doctor with no ratings has none, instead of showing a number", () => {
    expect(ratingText(null, 0)).toBe("No ratings yet");
    expect(ratingText(4, 0)).toBe("No ratings yet");
    expect(ratingText(4.5, 1)).toBe("4.5 (1 rating)");
    expect(ratingText(4.25, 12)).toBe("4.3 (12 ratings)");
  });

  it("writes fees in whole rupees, and says when none is set", () => {
    expect(formatMoney(2700)).toBe("PKR 2,700");
    expect(feeText(1800)).toBe("PKR 1,800");
    expect(feeText(null)).toBe("Fee not set");
  });

  it("tells whether any filter is on, ignoring the sort order", () => {
    expect(isFiltered(EMPTY_FILTERS)).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTERS, sort: "rating" })).toBe(false);
    expect(isFiltered({ ...EMPTY_FILTERS, query: "cardio" })).toBe(true);
    expect(isFiltered({ ...EMPTY_FILTERS, availableToday: true })).toBe(true);
  });

  it("knows which consultation types a doctor offers", () => {
    const doctor = { consultation_modes: ["in_clinic", "online"] };
    expect(offersMode(doctor, "online")).toBe(true);
    expect(offersMode(doctor, "home")).toBe(false);
  });
});

describe("appointments", () => {
  it("lets only a booked visit that has not started be moved or cancelled", () => {
    expect(isUpcoming(visit(), NOW)).toBe(true);
    expect(isUpcoming(visit({ date: "2026-12-02T09:00:00Z" }), NOW)).toBe(false); // started an hour ago
    expect(isUpcoming(visit({ status: "CANCELLED" }), NOW)).toBe(false);
    expect(isUpcoming(visit({ status: "COMPLETED" }), NOW)).toBe(false);
  });

  it("asks for a rating once, only for a completed visit", () => {
    expect(canRate(visit({ status: "COMPLETED" }))).toBe(true);
    expect(canRate(visit({ status: "COMPLETED", reviewed: true }))).toBe(false);
    expect(canRate(visit({ status: "BOOKED" }))).toBe(false);
  });

  it("puts upcoming visits soonest first and the rest newest first", () => {
    const a = visit({ id: 1, date: "2026-12-05T05:00:00Z" });
    const b = visit({ id: 2, date: "2026-12-03T05:00:00Z" });
    const c = visit({ id: 3, date: "2026-11-20T05:00:00Z", status: "COMPLETED" });
    const d = visit({ id: 4, date: "2026-11-25T05:00:00Z", status: "CANCELLED" });
    const { upcoming, past } = groupAppointments([a, c, b, d], NOW);
    expect(upcoming.map((x) => x.id)).toEqual([2, 1]);
    expect(past.map((x) => x.id)).toEqual([4, 3]);
  });

  it("words the status", () => {
    expect(statusLabel("NO_SHOW").label).toBe("Missed");
    expect(statusLabel("booked")).toEqual({ label: "Booked", tone: "success" });
    expect(statusLabel("SOMETHING_NEW").label).toBe("something new");
  });

  describe("paying", () => {
    it("shows paid with the amount", () =>
      expect(paymentLine(visit({ payment_status: "PAID" }))).toEqual({ kind: "paid", text: "Paid · PKR 2,000" }));
    it("offers to pay a booked visit with a fee", () =>
      expect(paymentLine(visit())).toEqual({ kind: "pay", text: "Pay PKR 2,000", amount: 2000 }));
    it("says when the doctor has set no fee", () =>
      expect(paymentLine(visit({ consultation_fee: null })).kind).toBe("nofee"));
    it("says nothing for a cancelled or missed visit", () => {
      expect(paymentLine(visit({ status: "CANCELLED" })).kind).toBe("none");
      expect(paymentLine(visit({ status: "NO_SHOW" })).kind).toBe("none");
    });
  });

  describe("joining an online visit", () => {
    const online = (over: Partial<Appointment> = {}) => visit({ mode: "online", ...over });
    it("is not offered for a visit in the clinic", () => expect(joinState(visit(), NOW)).toBe("not-online"));
    it("says the doctor has not added a link yet", () => expect(joinState(online(), NOW)).toBe("no-link"));
    it("says the link comes later when one exists but the server is not showing it yet", () =>
      expect(joinState(online({ has_meeting_link: true }), NOW)).toBe("later"));
    it("opens when the server sends the link", () =>
      expect(joinState(online({ has_meeting_link: true, meeting_url: "https://meet.example/x" }), NOW)).toBe("open"));
    it("is over after the visit ended, even with a link", () => {
      expect(
        joinState(
          online({ date: "2026-12-02T08:00:00Z", has_meeting_link: true, meeting_url: "https://meet.example/x" }),
          NOW,
        ),
      ).toBe("ended");
    });
    it("is not offered for a cancelled visit", () =>
      expect(joinState(online({ status: "CANCELLED", meeting_url: "https://x" }), NOW)).toBe("not-online"));
  });
});

describe("open times", () => {
  it("lists only the days that still have a free time, with those times", () => {
    const slots = {
      timezone: "Asia/Karachi",
      days: [
        { day: "2026-12-03", slots: [{ start: "a", end: "b", available: false }] },
        {
          day: "2026-12-04",
          slots: [
            { start: "c", end: "d", available: true },
            { start: "e", end: "f", available: false },
          ],
        },
        { day: "2026-12-05", slots: [] },
      ],
    };
    expect(openDays(slots)).toEqual([{ day: "2026-12-04", open: [{ start: "c", end: "d", available: true }] }]);
    expect(openDays(undefined)).toEqual([]);
  });
});

describe("payments", () => {
  const payment = (status: string): Payment => ({
    id: 1,
    user_id: 7,
    appointment_id: 1,
    amount: 2000,
    currency: "PKR",
    method: "card",
    purpose: "x",
    status,
    reference: "R",
    invoice_number: "INV",
    paid_at: null,
    refunded_at: null,
    created_at: "",
    updated_at: "",
  });

  it("words every payment status", () => {
    expect(paymentStatus("PAID").label).toBe("Paid");
    expect(paymentStatus("REFUND_FAILED").tone).toBe("danger");
    expect(paymentStatus("WEIRD_OLD_ONE").label).toBe("weird old one");
  });

  it("waits for Stripe to confirm, asking again while the payment is still pending", async () => {
    const answers = ["PENDING", "PENDING", "PAID"];
    const load = jest.fn(async () => payment(answers.shift() ?? "PAID"));
    const sleep = jest.fn(async () => {});
    const result = await waitForPayment(load, { delayMs: 1, sleep });
    expect(result.status).toBe("PAID");
    expect(load).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("gives up after a few tries and returns what it knows (still pending), without looping forever", async () => {
    const load = jest.fn(async () => payment("PENDING"));
    const result = await waitForPayment(load, { attempts: 4, sleep: async () => {} });
    expect(result.status).toBe("PENDING");
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("does not wait at all when the first answer is already final", async () => {
    const load = jest.fn(async () => payment("FAILED"));
    const sleep = jest.fn(async () => {});
    expect((await waitForPayment(load, { sleep })).status).toBe("FAILED");
    expect(sleep).not.toHaveBeenCalled();
  });
});
