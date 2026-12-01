/**
 * @jest-environment node
 *
 * Contract test against a REAL backend. Skipped unless LIVE_API_URL is set:
 *   LIVE_API_URL=http://127.0.0.1:8000 LIVE_EMAIL=patient-0001@demo.noramedlink.test LIVE_PASSWORD=... npx jest live
 * Start the backend with DISABLE_PAID_SERVICES=1. Signing in and out is all it does to the account.
 */
import { ApiClient } from "./client";
import { memoryTokenStore } from "./token-store";

const url = process.env.LIVE_API_URL;
const email = process.env.LIVE_EMAIL ?? "";
const password = process.env.LIVE_PASSWORD ?? "";
const run = url && email && password ? describe : describe.skip;

run("the API client against the real backend", () => {
  const make = () => {
    const store = memoryTokenStore(null);
    return { store, api: new ApiClient({ baseUrl: url!, tokens: store }) };
  };

  it("signs in and reads the current user, with the role in lower case", async () => {
    const { api } = make();
    const user = await api.signIn(email, password);
    expect(user.email).toBe(email);
    expect(user.role).toBe("patient");
    expect((await api.me()).id).toBe(user.id);
    await api.signOut();
  });

  it("says why a wrong password failed, in the server's words, and does not keep tokens", async () => {
    const { api, store } = make();
    await expect(api.signIn(email, "definitely-wrong")).rejects.toMatchObject({
      kind: "unauthorized",
      message: "Invalid email or password.",
    });
    expect(await store.read()).toBeNull();
  });

  it("renews an expired access token through the real refresh endpoint, once, and keeps working", async () => {
    const { api, store } = make();
    await api.signIn(email, password);
    const before = (await store.read())!;
    await store.write({ access: "expired.or.invalid", refresh: before.refresh });
    const other = new ApiClient({ baseUrl: url!, tokens: store });
    const results = await Promise.all([other.me(), other.me(), other.me(), other.me(), other.me()]); // five at once
    expect(new Set(results.map((user) => user.id)).size).toBe(1);
    const after = (await store.read())!;
    expect(after.refresh).not.toBe(before.refresh); // it rotated
    await expect(other.me()).resolves.toBeTruthy(); // and the session survived the race
    await other.signOut();
  });

  it("ends the session on the server at sign out: the old refresh token no longer renews anything", async () => {
    const { api, store } = make();
    await api.signIn(email, password);
    const held = (await store.read())!;
    await api.signOut();
    // The access token is a stateless 15-minute JWT, so it may still be accepted until it expires. What sign-out
    // guarantees is that the refresh token is dead: with an expired access token the session cannot be renewed.
    const stale = new ApiClient({
      baseUrl: url!,
      tokens: memoryTokenStore({ access: "expired.or.invalid", refresh: held.refresh }),
    });
    await expect(stale.me()).rejects.toMatchObject({ kind: "unauthorized" });
  });

  it("turns a real validation failure into one readable sentence", async () => {
    const { api } = make();
    const error = await api
      .post(
        "/auth/signup",
        { role: "patient", full_name: "A", email: "nope", password: "x", confirm_password: "y", phone: "1" },
        { auth: false },
      )
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: "validation" });
    expect((error as Error).message).not.toMatch(/[{}\[\]]/);
    expect((error as Error).message.length).toBeGreaterThan(5);
  });

  it("refuses a private endpoint without a session before touching the network", async () => {
    const { api } = make();
    await expect(api.get("/auth/me")).rejects.toMatchObject({ kind: "unauthorized" });
  });
});
