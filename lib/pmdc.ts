/**
 * PMDC registration numbers. Mirrors backend/services/pmdc.py (normalize_registration), which checks again.
 *
 * The PMDC register searches an exact number in the form `digits-ending`, for example `12345-P` or `1815-AJK`.
 * The endings the register has numbers under were found by asking it: P, N, S, B, D, F, M and AJK. "12345P",
 * "12345/P" and "12345" find nothing there, so a number is written in that form before it is saved. Some
 * certificates add a sub-number before the ending, for example `905733-01-M` (confirmed live on the register);
 * that sub-number's own leading zero is kept exactly as typed, since it is part of the register's exact match.
 */
export const PMDC_SUFFIXES = ["AJK", "B", "D", "F", "M", "N", "P", "S"] as const;
export const PMDC_EXAMPLE = "12345-P";
export const PMDC_FORMAT_HELP = `Enter the number as printed on your PMDC certificate: digits, a dash and the ending (${PMDC_SUFFIXES.join(", ")}), for example ${PMDC_EXAMPLE} or 1815-AJK. Some certificates add a second number before the ending, for example 905733-01-M; enter that exactly as printed too.`;
/** The PMDC page where anyone can look a doctor up by registration number. */
export const PMDC_REGISTER_URL = "https://pmdc.pk/";

const PREFIX = /^(?:(?:PM\s*&\s*DC|PM\s*AND\s*DC|PMDC|PMC|REGISTRATION|REGD?|NUMBER|NO|NUM|ID)\b[\s.:#/-]*)+/;
// Main number, an optional sub-number (905733-01-M), then the letter ending.
const NUMBER = /^([0-9]{1,7})(?:[-/\s]([0-9]{1,3}))?\s*[-/\s]?\s*([A-Z]{1,3})$/;

/** Numbers from 9,900,000 up are reserved for demo accounts (7 digits: the register has none), so no signup may use one. */
export const PMDC_DEMO_RESERVED_FROM = 9_900_000;
export const PMDC_DEMO_RESERVED_HELP =
  "That number is in the range reserved for demo accounts, so it cannot be used to sign up. Enter the number printed on your PMDC certificate.";

/** True for a registration number in the range reserved for demo accounts. */
export function isReservedPmdc(raw: string): boolean {
  const normalized = normalizePmdc(raw);
  return normalized !== null && parseInt(normalized.split("-")[0], 10) >= PMDC_DEMO_RESERVED_FROM;
}

/** The number in the form the register searches on ("12345-P", "905733-01-M"), or null when it does not fit. */
export function normalizePmdc(raw: string): string | null {
  const dashed = raw.replace(/[‐-—−]/g, "-").toUpperCase().split(/\s+/).filter(Boolean).join(" ");
  const text = dashed.replace(PREFIX, "").replace(/^[ .:#]+|[ .:#]+$/g, "");
  const match = NUMBER.exec(text);
  if (!match) return null;
  const subNumber = match[2];
  const suffix = match[3];
  const number = parseInt(match[1], 10); // the register has no leading zeros on the leading number
  const known = (PMDC_SUFFIXES as readonly string[]).includes(suffix);
  if (!known || number < 1 || number > 9_999_999) return null; // checked after the zeros go
  return subNumber ? `${number}-${subNumber}-${suffix}` : `${number}-${suffix}`;
}
