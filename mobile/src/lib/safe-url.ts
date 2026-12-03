import { Linking } from "react-native";

/**
 * Links that come from somewhere else (a doctor's meeting link, a payment page, a signed file link) are opened only when
 * they are web addresses of the kind expected. A link with another scheme (`tel:`, `intent:`, `file:`, `javascript:`) or with
 * a user name in it (`https://trusted.example@evil.example`) is refused, so a stored value cannot make the phone do
 * something else.
 */
export function isSafeWebUrl(value: string | null | undefined, options: { allowHttp?: boolean } = {}): boolean {
  if (!value) return false;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return options.allowHttp === true && url.protocol === "http:";
}

/** Opens a link in the phone's browser or app; returns false (and opens nothing) when it is not a safe web address. */
export async function openWebUrl(
  value: string | null | undefined,
  options: { allowHttp?: boolean } = {},
): Promise<boolean> {
  if (!isSafeWebUrl(value, options) || !value) return false;
  await Linking.openURL(value.trim());
  return true;
}

/** A phone number reduced to what a dialler needs: digits, a leading plus, and nothing else. */
export function dialLink(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "");
  return /^\+?\d{4,20}$/.test(digits) ? `tel:${digits}` : null;
}
