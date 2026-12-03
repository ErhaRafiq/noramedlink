import type { Href } from "expo-router";

/**
 * Where a notification leads inside the phone app, by what it is about and who is reading. The server's own `link` is a
 * page of the website, so the app does not use it. Null: nothing better than the notifications list.
 */
export function routeFor(kind: string, role: "patient" | "doctor"): Href | null {
  const is = (...prefixes: string[]) => prefixes.some((p) => kind.startsWith(p));
  if (role === "doctor") {
    if (is("appointment_", "review_", "payment_")) return "/(doctor)";
    if (is("home_visit_")) return "/visits";
    if (is("account_", "doctor_")) return "/account";
    return null;
  }
  if (is("appointment_", "review_")) return "/doctors/my-appointments";
  if (is("home_visit_")) return "/doctors/home-visits";
  if (is("payment_")) return "/doctors/payments";
  if (is("prescription_")) return "/health/prescriptions";
  if (is("access_", "record_")) return "/health/record";
  if (is("account_")) return "/account";
  return null;
}
