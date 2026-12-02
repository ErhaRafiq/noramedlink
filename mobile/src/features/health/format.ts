/** Dates the way the website writes them: "30 Apr 2026". Both accept a date (YYYY-MM-DD) or a full timestamp. */

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(+date) ? null : date;
}

export function formatDay(value: string | null | undefined, fallback = "not recorded"): string {
  const date = parseDate(value);
  return date ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : fallback;
}

export function formatShortDay(value: string | null | undefined): string {
  const date = parseDate(value);
  return date ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
}

export function formatTime(value: string | null | undefined): string {
  const date = parseDate(value);
  return date ? date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
}

/** "Female" from "female"; keeps the rest as typed. */
export function capitalise(text: string | null | undefined): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/** The first name for a greeting. A leading tag such as "[DEMO]" (demo data) is not part of the name. */
export function firstName(fullName: string): string {
  const withoutTag = fullName.replace(/^\s*(\[[^\]]*\]\s*)+/, "").trim();
  return withoutTag.split(/\s+/)[0] || fullName.trim();
}
