import { ApiClient } from "./client";
import { ApiError } from "./errors";
import { memoryTokenStore } from "./token-store";

type Call = { url: string; method: string; auth: string | null; body: unknown };

/** A fake server: `routes` decide each answer; every call is recorded. */
type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

function fakeServer(handler: (call: Call) => Answer | Promise<Answer>) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    const call: Call = {
      url,
      method: init.method ?? "GET",
      auth: headers.Authorization ?? null,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    const result = await handler(call);
    return new Response(result.body === undefined ? null : JSON.stringify(result.body), {
      status: result.status,
      headers: result.headers,
    });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const USER = {
  id: 1,
  full_name: "A",
  email: "a@b.co",
  role: "PATIENT",
  phone: "1",
  is_email_verified: true,
  is_identity_verified: false,
  verification_status: "x",
};

function client(
  server: ReturnType<typeof fakeServer>,
  tokens = { access: "old", refresh: "r1" },
  onSignedOut = jest.fn(),
) {
  const store = memoryTokenStore(tokens);
  return {
    api: new ApiClient({
      baseUrl: "http://host:8000/",
      tokens: store,
      fetchImpl: server.fetchImpl,
      onSignedOut,
      timeoutMs: 200,
    }),
    store,
    onSignedOut,
  };
}

describe("ApiClient", () => {
  beforeEach(() => {
    jest.spyOn(console, "warn").mockImplementation(() => {}); // the client logs a failed request once, in development
  });
  afterEach(() => jest.restoreAllMocks());

  it("calls the global fetch on its own, not as a method of the client (browsers refuse that)", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = function (this: unknown) {
      if (this instanceof ApiClient) throw new TypeError("Illegal invocation");
      return Promise.resolve(new Response("{}", { status: 200 }));
    } as unknown as typeof fetch;
    try {
      const api = new ApiClient({ baseUrl: "http://h", tokens: memoryTokenStore(null) });
      await expect(api.get("/x", { auth: false })).resolves.toEqual({});
    } finally {
      globalThis.fetch = original;
    }
  });

  it("sends the access token and builds the query without empty values", async () => {
    const server = fakeServer(() => ({ status: 200, body: { ok: true } }));
    const { api } = client(server);
    await api.get("/x", { query: { q: "a b", limit: 5, skip: undefined, none: null, blank: "", tags: ["p", "q"] } });
    expect(server.calls[0].url).toBe("http://host:8000/x?q=a%20b&limit=5&tags=p&tags=q");
    expect(server.calls[0].auth).toBe("Bearer old");
  });

  it("refuses to call a private endpoint with no session, without touching the network", async () => {
    const server = fakeServer(() => ({ status: 200 }));
    const { api } = client(server, null as never);
    await expect(api.get("/x")).rejects.toMatchObject({ kind: "unauthorized" });
    expect(server.calls).toHaveLength(0);
  });

  it("on 401 refreshes once, keeps the new tokens and repeats the request", async () => {
    const server = fakeServer((call) => {
      if (call.url.endsWith("/auth/refresh"))
        return { status: 200, body: { access_token: "new", refresh_token: "r2", token_type: "bearer", user: USER } };
      return call.auth === "Bearer new"
        ? { status: 200, body: { done: 1 } }
        : { status: 401, body: { detail: "expired" } };
    });
    const { api, store } = client(server);
    await expect(api.get("/x")).resolves.toEqual({ done: 1 });
    expect(server.calls.map((c) => c.url.replace("http://host:8000", ""))).toEqual(["/x", "/auth/refresh", "/x"]);
    expect(server.calls[1].body).toEqual({ refresh_token: "r1" });
    expect(await store.read()).toEqual({ access: "new", refresh: "r2" });
  });

  it("shares ONE refresh between parallel requests that all got a 401 (the backend uses a refresh token up)", async () => {
    let refreshes = 0;
    const server = fakeServer(async (call) => {
      if (call.url.endsWith("/auth/refresh")) {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return { status: 200, body: { access_token: "new", refresh_token: "r2", token_type: "bearer", user: USER } };
      }
      return call.auth === "Bearer new" ? { status: 200, body: { ok: 1 } } : { status: 401, body: {} };
    });
    const { api } = client(server);
    const results = await Promise.all([api.get("/a"), api.get("/b"), api.get("/c")]);
    expect(results).toHaveLength(3);
    expect(refreshes).toBe(1);
  });

  it("ends the session and tells the app when the refresh token is refused", async () => {
    const server = fakeServer(() => ({ status: 401, body: { detail: "Sign in again." } }));
    const { api, store, onSignedOut } = client(server);
    await expect(api.get("/x")).rejects.toMatchObject({ kind: "unauthorized" });
    expect(await store.read()).toBeNull();
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    await expect(api.get("/x")).rejects.toMatchObject({ kind: "unauthorized" }); // and nothing more is sent
    expect(server.calls).toHaveLength(2);
  });

  it("keeps the session when the refresh fails because the network or the server is down", async () => {
    const server = fakeServer((call) => {
      if (call.url.endsWith("/auth/refresh")) return { status: 503, body: { detail: "down" } };
      return { status: 401, body: {} };
    });
    const { api, store, onSignedOut } = client(server);
    await expect(api.get("/x")).rejects.toMatchObject({ kind: "server" });
    expect(await store.read()).toEqual({ access: "old", refresh: "r1" });
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it("does not try to refresh when signing in with a wrong password", async () => {
    const server = fakeServer(() => ({ status: 401, body: { detail: "Invalid email or password." } }));
    const { api } = client(server);
    await expect(api.signIn("a@b.co", "bad")).rejects.toMatchObject({
      kind: "unauthorized",
      message: "Invalid email or password.",
    });
    expect(server.calls).toHaveLength(1);
  });

  it("signs in, stores both tokens and lower-cases the role", async () => {
    const server = fakeServer(() => ({
      status: 200,
      body: { access_token: "A", refresh_token: "R", token_type: "bearer", user: USER },
    }));
    const { api, store } = client(server, null as never);
    const user = await api.signIn("a@b.co", "pw");
    expect(user.role).toBe("patient");
    expect(await store.read()).toEqual({ access: "A", refresh: "R" });
  });

  it("signs out on the phone even when the server cannot be reached", async () => {
    const server = fakeServer(() => {
      throw new TypeError("Network request failed");
    });
    const { api, store } = client(server);
    await api.signOut();
    expect(await store.read()).toBeNull();
  });

  describe("errors", () => {
    const failing = (status: number, body?: unknown, headers?: Record<string, string>) =>
      client(fakeServer(() => ({ status, body, headers }))).api.post("/x", {}, { auth: false });

    it("uses the backend's sentence", async () => {
      await expect(failing(409, { detail: "Email already registered" })).rejects.toMatchObject({
        kind: "conflict",
        message: "Email already registered",
      });
    });

    it("turns a 422 validation list into one readable sentence", async () => {
      const body = {
        detail: [{ loc: ["body", "password"], msg: "Value error, Password must have a number.", type: "value_error" }],
      };
      await expect(failing(422, body)).rejects.toMatchObject({
        kind: "validation",
        message: "Password must have a number.",
      });
    });

    it("names the field when the message does not", async () => {
      const body = {
        detail: [
          { loc: ["body", "phone_number"], msg: "String should have at least 7 characters", type: "string_too_short" },
        ],
      };
      await expect(failing(422, body)).rejects.toMatchObject({
        message: "phone number: String should have at least 7 characters",
      });
    });

    it("reads Retry-After on a 429", async () => {
      await expect(
        failing(429, { detail: "Too many attempts. Try again in 30 seconds." }, { "Retry-After": "30" }),
      ).rejects.toMatchObject({ kind: "rateLimited", retryAfter: 30 });
    });

    it("never shows server internals on a 500", async () => {
      await expect(failing(500, { detail: "Traceback (most recent call last) ..." })).rejects.toMatchObject({
        kind: "server",
        message: expect.not.stringContaining("Traceback"),
      });
    });

    it("reports a dead network as a network error", async () => {
      const server = fakeServer(() => {
        throw new TypeError("Network request failed");
      });
      const error: unknown = await client(server)
        .api.get("/x", { auth: false })
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).kind).toBe("network");
    });

    it("reports a slow server as a timeout", async () => {
      const slow = (async (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        )) as unknown as typeof fetch;
      const api = new ApiClient({
        baseUrl: "http://h",
        tokens: memoryTokenStore(null),
        fetchImpl: slow,
        timeoutMs: 30,
      });
      await expect(api.get("/x", { auth: false })).rejects.toMatchObject({ kind: "timeout" });
    });
  });
});
