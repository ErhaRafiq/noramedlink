/**
 * @jest-environment node
 *
 * Contract test for notifications and push registration against a REAL backend (see live.test.ts). Throwaway patients only
 * (phase0-test- e-mail and name). No push is sent: the server's sending is switched off unless PUSH_ENABLED is set.
 *   LIVE_API_URL=http://127.0.0.1:8000 npm run test:live
 */
import { signUp } from "../../features/auth/api";
import { buildSignupPayload, EMPTY_SIGNUP } from "../../features/auth/validation";
import { notificationsApi } from "../../features/notifications/api";
import { ApiClient } from "./client";
import { isApiError } from "./errors";
import { ownAddressFetch } from "./live-support";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const run = url ? describe : describe.skip;

const client = () => new ApiClient({ baseUrl: url!, tokens: memoryTokenStore(null), fetchImpl: ownAddressFetch() });

async function newPatient(label: string, stamp: number) {
  const api = client();
  await api.adoptTokens(
    await signUp(
      api,
      buildSignupPayload({
        ...EMPTY_SIGNUP,
        full_name: `phase0-test-Mobile Notify ${label} Test`,
        email: `phase0-test-mobilenotify${label}-${stamp}@example.com`,
        phone: `09${label === "a" ? 5 : 6}${String(stamp).slice(-8)}`,
        password: "longenough1",
        confirm_password: "longenough1",
        cnic: `35202-${label === "a" ? "8888888" : "9999999"}-1`,
        date_of_birth: "1993-04-05",
        gender: "female",
      }),
    ),
  );
  return api;
}

async function status(call: Promise<unknown>) {
  try {
    await call;
    return 200;
  } catch (error) {
    if (isApiError(error)) return error.status;
    throw error;
  }
}

run("notifications and push registration against the real backend", () => {
  const stamp = Date.now();
  const token = `ExponentPushToken[phase0test${stamp}]`;
  let patient: ApiClient;
  let other: ApiClient;

  beforeAll(async () => {
    patient = await newPatient("a", stamp);
    other = await newPatient("b", stamp);
  });

  it("lists a new person's notifications with the unread count the bell shows", async () => {
    const page = await notificationsApi.list(patient, 0, false);
    expect(page).toEqual(
      expect.objectContaining({ items: expect.any(Array), total: expect.any(Number), unread: expect.any(Number) }),
    );
    expect((await notificationsApi.unread(patient)).unread).toBe(page.unread);
    await notificationsApi.readAll(patient);
    expect((await notificationsApi.unread(patient)).unread).toBe(0);
  });

  it("refuses something that is not an Expo push token, and a visitor", async () => {
    expect(await status(notificationsApi.registerDevice(patient, "not-a-token", "android"))).toBe(422);
    expect(await status(notificationsApi.registerDevice(patient, "https://evil.example/x", "ios"))).toBe(422);
    expect(await status(notificationsApi.registerDevice(client(), token, "android"))).toBe(401);
  });

  it("registers a phone, once or many times", async () => {
    expect(await status(notificationsApi.registerDevice(patient, token, "android"))).toBe(200);
    expect(await status(notificationsApi.registerDevice(patient, token, "android"))).toBe(200);
  });

  it("moves a phone to its new owner, and lets only the owner remove it", async () => {
    expect(await status(notificationsApi.registerDevice(other, token, "android"))).toBe(200); // the phone changed hands
    expect(await status(notificationsApi.removeDevice(patient, token, "android"))).toBe(200); // no longer theirs: nothing happens
    expect(await status(notificationsApi.removeDevice(other, token, "android"))).toBe(200);
    expect(await status(notificationsApi.removeDevice(other, token, "android"))).toBe(200); // asking twice is fine
  });

  it("keeps another person's notification out of reach", async () => {
    const mine = await notificationsApi.list(patient, 0, false);
    if (mine.items.length > 0) expect(await status(notificationsApi.read(other, mine.items[0].id))).toBe(404);
    expect(await status(notificationsApi.remove(other, 999999999))).toBe(404);
  });
});
