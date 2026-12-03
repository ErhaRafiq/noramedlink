import type { OverviewAppointment } from "./types";

export function isBooked(a: Pick<OverviewAppointment, "status">): boolean {
  return a.status.toUpperCase() === "BOOKED";
}

/** Booked visits that have not ended yet, soonest first; everything else, newest first. */
export function splitAppointments(items: OverviewAppointment[], now = Date.now()) {
  const ends = (a: OverviewAppointment) => new Date(a.date).getTime() + a.durationMinutes * 60_000;
  const upcoming = items
    .filter((a) => isBooked(a) && ends(a) > now)
    .sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const earlier = items.filter((a) => !upcoming.includes(a)).sort((a, b) => +new Date(b.date) - +new Date(a.date));
  return { upcoming, earlier };
}

/** The link must be a web address; empty clears it. The server checks it again. */
export function meetingLinkProblem(value: string): string | null {
  const v = value.trim();
  if (v === "") return null;
  if (v.length > 500) return "The link is too long.";
  return /^https?:\/\/\S+$/i.test(v) ? null : "Enter a link that starts with https://";
}

export function minutesLeft(until: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(until).getTime() - now) / 60_000));
}

export function accessText(until: string, now = Date.now()): string {
  const m = minutesLeft(until, now);
  if (m <= 0) return "Access has ended.";
  return m >= 60 ? `Access ends in about ${Math.round(m / 60)} h.` : `Access ends in ${m} min.`;
}
