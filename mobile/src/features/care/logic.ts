import type { BadgeTone } from "@/components/ui/Badge";
import type { Appointment, ConsultationMode, Doctor, DoctorFilters, DoctorSort, Payment, Slots } from "./types";

export const MODE_LABEL: Record<ConsultationMode, string> = {
  in_clinic: "In clinic",
  online: "Online",
  home: "Home visit",
};

export function modeLabel(mode: string): string {
  return MODE_LABEL[mode as ConsultationMode] ?? mode;
}

export const SORTS: { value: DoctorSort; label: string }[] = [
  { value: "soonest", label: "Soonest available" },
  { value: "rating", label: "Highest rated" },
  { value: "fee", label: "Lowest fee" },
  { value: "experience", label: "Most experienced" },
  { value: "name", label: "Name" },
];

export const EMPTY_FILTERS: DoctorFilters = {
  query: "",
  specialty: "",
  city: "",
  mode: "",
  availableToday: false,
  pmdcVerified: false,
  gender: "",
  maxFee: "",
  minRating: "",
  sort: "soonest",
};

export function isFiltered(filters: DoctorFilters): boolean {
  const { sort: _sort, ...rest } = filters;
  void _sort;
  return Object.values(rest).some((value) => value !== "" && value !== false);
}

export function formatMoney(amount: number, currency = "PKR"): string {
  return `${currency} ${amount.toLocaleString("en-US")}`;
}

export function feeText(fee: number | null | undefined): string {
  return fee ? formatMoney(fee) : "Fee not set";
}

/** Real values only: no rating yet is said so, never shown as a number. */
export function ratingText(rating: number | null, count: number): string {
  return rating === null || count === 0
    ? "No ratings yet"
    : `${rating.toFixed(1)} (${count} rating${count === 1 ? "" : "s"})`;
}

export function offersMode(doctor: Pick<Doctor, "consultation_modes">, mode: string): boolean {
  return (doctor.consultation_modes as string[]).includes(mode);
}

// --- appointments -------------------------------------------------------------------------------

export const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  BOOKED: { label: "Booked", tone: "success" },
  COMPLETED: { label: "Completed", tone: "info" },
  NO_SHOW: { label: "Missed", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
};

export function statusLabel(status: string): { label: string; tone: BadgeTone } {
  return STATUS[status.toUpperCase()] ?? { label: status.toLowerCase().replaceAll("_", " "), tone: "neutral" };
}

/** Booked and not yet started: the only visits that can be moved or cancelled. */
export function isUpcoming(appointment: Pick<Appointment, "status" | "date">, now = new Date()): boolean {
  return appointment.status.toUpperCase() === "BOOKED" && new Date(appointment.date).getTime() > now.getTime();
}

export function canRate(appointment: Pick<Appointment, "status" | "reviewed">): boolean {
  return appointment.status.toUpperCase() === "COMPLETED" && !appointment.reviewed;
}

export type PaymentLine =
  | { kind: "paid"; text: string }
  | { kind: "pay"; text: string; amount: number }
  | { kind: "nofee"; text: string }
  | { kind: "none" };

/** What to say about paying for an appointment, as on the website. */
export function paymentLine(
  appointment: Pick<Appointment, "status" | "payment_status" | "consultation_fee">,
): PaymentLine {
  const status = appointment.status.toUpperCase();
  if (appointment.payment_status.toUpperCase() === "PAID") {
    return {
      kind: "paid",
      text: `Paid${appointment.consultation_fee ? ` · ${formatMoney(appointment.consultation_fee)}` : ""}`,
    };
  }
  if (status !== "BOOKED" && status !== "COMPLETED") return { kind: "none" };
  if (!appointment.consultation_fee) return { kind: "nofee", text: "Payment: the doctor has not set a fee yet." };
  return {
    kind: "pay",
    text: `Pay ${formatMoney(appointment.consultation_fee)}`,
    amount: appointment.consultation_fee,
  };
}

export type JoinState = "not-online" | "no-link" | "later" | "open" | "ended";

/**
 * Joining an online visit. The server sends the link only from 15 minutes before the start until the end, so the link
 * being there is what opens the button; the rest only explains why it is not there.
 */
export function joinState(
  appointment: Pick<Appointment, "mode" | "status" | "date" | "duration_minutes" | "meeting_url" | "has_meeting_link">,
  now = new Date(),
): JoinState {
  if (appointment.mode !== "online" || appointment.status.toUpperCase() !== "BOOKED") return "not-online";
  const end = new Date(appointment.date).getTime() + appointment.duration_minutes * 60_000;
  if (now.getTime() >= end) return "ended";
  if (appointment.meeting_url) return "open";
  return appointment.has_meeting_link ? "later" : "no-link";
}

export const JOIN_TEXT: Record<Exclude<JoinState, "open" | "not-online">, string> = {
  later: "The Join button appears 15 minutes before the start. Pull down to refresh then.",
  "no-link": "The doctor has not added the meeting link yet. You will be told when they do.",
  ended: "",
};

/** Upcoming visits soonest first, then the rest newest first. */
export function groupAppointments<T extends Pick<Appointment, "status" | "date">>(items: T[], now = new Date()) {
  const upcoming = items.filter((a) => isUpcoming(a, now)).sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const past = items.filter((a) => !isUpcoming(a, now)).sort((a, b) => +new Date(b.date) - +new Date(a.date));
  return { upcoming, past };
}

// --- slots --------------------------------------------------------------------------------------

/** Days that still have an open time, with how many (days with none are left out). */
export function openDays(slots: Slots | undefined) {
  return (slots?.days ?? [])
    .map((day) => ({ day: day.day, open: day.slots.filter((s) => s.available) }))
    .filter((day) => day.open.length > 0);
}

// --- payments -----------------------------------------------------------------------------------

export const PAYMENT_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  PAID: { label: "Paid", tone: "success" },
  PENDING: { label: "Waiting for payment", tone: "warning" },
  FAILED: { label: "Failed", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  REFUND_PENDING: { label: "Refund on its way", tone: "info" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  REFUND_FAILED: { label: "Refund needs attention", tone: "danger" },
};

export function paymentStatus(status: string): { label: string; tone: BadgeTone } {
  return PAYMENT_STATUS[status.toUpperCase()] ?? { label: status.toLowerCase().replaceAll("_", " "), tone: "neutral" };
}

/**
 * After the person comes back from Stripe's page, the payment is confirmed by Stripe calling the server (a webhook), which
 * can take a few seconds. Ask for the payment a few times until it is no longer PENDING.
 */
/** How long to wait for Stripe to confirm. Tests shorten it. */
export const paymentPolling = { attempts: 8, delayMs: 2000 };

export async function waitForPayment(
  load: () => Promise<Payment>,
  options: { attempts?: number; delayMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<Payment> {
  const {
    attempts = paymentPolling.attempts,
    delayMs = paymentPolling.delayMs,
    sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  } = options;
  let payment = await load();
  for (let i = 1; i < attempts && payment.status.toUpperCase() === "PENDING"; i += 1) {
    await sleep(delayMs);
    payment = await load();
  }
  return payment;
}
