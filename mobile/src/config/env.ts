/**
 * The values the app is configured with. Read once, checked once, so a wrong setting fails with a clear message at the
 * start instead of as a confusing network error on some screen.
 */

import Constants from "expo-constants";

export type AppEnv = { apiUrl: string };

export type EnvResult = { ok: true; env: AppEnv } | { ok: false; problem: string };

/**
 * `production` is true in a production build: it must talk to the server over https, so a wrong setting cannot send
 * health data over a plain connection. Other builds may use http (a laptop on the local network).
 */
export function readEnv(raw: { EXPO_PUBLIC_API_URL?: string }, production = false): EnvResult {
  const value = (raw.EXPO_PUBLIC_API_URL ?? "").trim();
  if (!value) {
    return {
      ok: false,
      problem: "EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and put the backend address in it.",
    };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, problem: `EXPO_PUBLIC_API_URL is not a web address: ${value}` };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, problem: "EXPO_PUBLIC_API_URL must start with http:// or https://" };
  }
  if (production && url.protocol !== "https:") {
    return { ok: false, problem: "A production build must use an https:// server address." };
  }
  return { ok: true, env: { apiUrl: value.replace(/\/+$/, "") } };
}

// Expo replaces process.env.EXPO_PUBLIC_* with the literal value at build time, so the name must be written in full.
const variant = (Constants.expoConfig?.extra as { variant?: string } | undefined)?.variant;
export const envResult = readEnv({ EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL }, variant === "production");
