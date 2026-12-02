/**
 * Helpers for the live tests. The backend counts sign-ups and sign-ins per client address (5 sign-ups a minute) and
 * believes X-Forwarded-For from localhost, so each test client gets an address of its own.
 */
let counter = 0;
const base = 100 + Math.floor(Math.random() * 100);

export function ownAddressFetch(): typeof fetch {
  counter += 1;
  const ip = `198.51.${base}.${counter}`;
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set("x-forwarded-for", ip);
    return fetch(input, { ...init, headers });
  }) as typeof fetch;
}
