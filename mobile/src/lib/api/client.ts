import { devWarn } from "../log";
import { ApiError, errorFromResponse, networkError } from "./errors";
import type { TokenStore, Tokens } from "./token-store";
import type { TokenResponse, User } from "../types";

export type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

export type RequestOptions = {
  query?: Query;
  /** A plain object is sent as JSON; FormData is sent as it is (uploads). */
  body?: unknown;
  /** false for the endpoints that are called before sign-in (login, signup, password reset). */
  auth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type ApiClientOptions = {
  baseUrl: string;
  tokens: TokenStore;
  /** Called once when the session is over for good (refresh refused), so the app can show the sign-in screen. */
  onSignedOut?: () => void;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 15_000;

export function buildQuery(query?: Query): string {
  if (!query) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(item))}`);
    }
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

/** The backend may send the role in any case (it stores "DOCTOR"); the app works with lower case. */
export function normaliseUser(user: User): User {
  return { ...user, role: String(user.role).toLowerCase() as User["role"] };
}

function normaliseTokenResponse(body: TokenResponse): TokenResponse {
  return { ...body, user: normaliseUser(body.user) };
}

/**
 * The one way the app talks to the backend.
 *
 * - Adds the access token. On a 401 it refreshes the session and repeats the request once.
 * - Refresh is single-flight: the backend uses a refresh token up when it rotates, so two requests that both got a 401
 *   must share one refresh, never start two (the second would present a token that was just used).
 * - A refresh that fails because of the network keeps the session; only an answer from the server that refuses the
 *   refresh token ends it.
 * - Never logs a token, a request body or a response body.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly store: TokenStore;
  private onSignedOut?: () => void;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private current: Tokens | null | undefined; // undefined: not read from the store yet
  private refreshing: Promise<Tokens> | null = null;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.store = options.tokens;
    this.onSignedOut = options.onSignedOut;
    // Called through a wrapper: `fetch` stored on this object would run with the wrong `this` and browsers refuse that.
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** The backend's address, for building a link the phone opens itself (a file, with its own signature). */
  get address(): string {
    return this.baseUrl;
  }

  /** The sign-in header, for an image the phone loads itself from a private address (profile pictures). */
  async authorizationHeader(): Promise<Record<string, string>> {
    const held = await this.tokens();
    return held ? { Authorization: `Bearer ${held.access}` } : {};
  }

  // --- tokens ---------------------------------------------------------------------------------

  private async tokens(): Promise<Tokens | null> {
    if (this.current === undefined) this.current = await this.store.read();
    return this.current;
  }

  private async setTokens(tokens: Tokens): Promise<void> {
    this.current = tokens;
    await this.store.write(tokens);
  }

  private async endSession(): Promise<void> {
    this.current = null;
    await this.store.clear();
    this.onSignedOut?.();
  }

  /** Registers who to tell when the server ends the session for good; returns a function that unregisters. */
  listenForSignOut(listener: () => void): () => void {
    this.onSignedOut = listener;
    return () => {
      if (this.onSignedOut === listener) this.onSignedOut = undefined;
    };
  }

  async hasSession(): Promise<boolean> {
    return (await this.tokens()) !== null;
  }

  // --- requests -------------------------------------------------------------------------------

  get<T>(path: string, options?: Omit<RequestOptions, "body">) {
    return this.request<T>("GET", path, options);
  }
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "body">) {
    return this.request<T>("POST", path, { ...options, body });
  }
  put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "body">) {
    return this.request<T>("PUT", path, { ...options, body });
  }
  patch<T>(path: string, body?: unknown, options?: Omit<RequestOptions, "body">) {
    return this.request<T>("PATCH", path, { ...options, body });
  }
  delete<T>(path: string, options?: Omit<RequestOptions, "body">) {
    return this.request<T>("DELETE", path, options);
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const wantsAuth = options.auth !== false;
    const used = wantsAuth ? await this.tokens() : null;
    if (wantsAuth && !used) throw new ApiError("unauthorized", 401, "Sign in to continue.");

    const first = await this.send(method, path, options, used?.access);
    if (first.status !== 401 || !wantsAuth) return this.finish<T>(first);

    // The access token was refused. If another request already renewed the session, use that; otherwise renew it.
    const latest = await this.tokens();
    let renewed: Tokens;
    if (latest && latest.access !== used?.access) {
      renewed = latest;
    } else {
      renewed = await this.refreshOnce(); // throws "unauthorized" if the session is over; other failures keep it
    }
    return this.finish<T>(await this.send(method, path, options, renewed.access));
  }

  private async send(method: string, path: string, options: RequestOptions, access?: string): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, options.timeoutMs ?? this.timeoutMs);
    const outside = options.signal;
    const forward = () => controller.abort();
    if (outside) {
      if (outside.aborted) controller.abort();
      else outside.addEventListener("abort", forward, { once: true });
    }

    const headers: Record<string, string> = { Accept: "application/json" };
    if (access) headers.Authorization = `Bearer ${access}`;
    let body: BodyInit | undefined;
    if (options.body instanceof FormData) {
      body = options.body; // the runtime sets the multipart boundary
    } else if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    try {
      return await this.fetchImpl(`${this.baseUrl}${path}${buildQuery(options.query)}`, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (error) {
      if (outside?.aborted) throw error; // the caller cancelled: not a failure to report
      if (!timedOut) devWarn(`[api] ${method} ${path} did not complete`); // no tokens, bodies or error text
      throw networkError(timedOut);
    } finally {
      clearTimeout(timer);
      outside?.removeEventListener("abort", forward);
    }
  }

  private async finish<T>(response: Response): Promise<T> {
    const text = await response.text();
    let parsed: unknown;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
    }
    if (!response.ok) throw errorFromResponse(response.status, parsed, response.headers.get("Retry-After"));
    return parsed as T;
  }

  // --- the session ----------------------------------------------------------------------------

  private refreshOnce(): Promise<Tokens> {
    if (!this.refreshing) {
      this.refreshing = this.refresh().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async refresh(): Promise<Tokens> {
    const held = await this.tokens();
    if (!held) throw new ApiError("unauthorized", 401, "Sign in to continue.");
    const response = await this.send("POST", "/auth/refresh", { body: { refresh_token: held.refresh } }); // network failure: keeps the session
    if (response.status === 401 || response.status === 403) {
      await this.endSession();
      throw new ApiError("unauthorized", 401, "Your session has ended. Sign in again.");
    }
    const body = await this.finish<TokenResponse>(response); // other failures (5xx, 429) throw and keep the session
    const next = { access: body.access_token, refresh: body.refresh_token };
    await this.setTokens(next);
    return next;
  }

  /** Signs in and keeps the tokens. */
  async signIn(email: string, password: string): Promise<User> {
    const body = normaliseTokenResponse(
      await this.post<TokenResponse>("/auth/login", { email, password }, { auth: false }),
    );
    await this.setTokens({ access: body.access_token, refresh: body.refresh_token });
    return body.user;
  }

  /** Keeps the tokens from a sign-up reply (the account is signed in at once). */
  async adoptTokens(body: TokenResponse): Promise<User> {
    const normalised = normaliseTokenResponse(body);
    await this.setTokens({ access: normalised.access_token, refresh: normalised.refresh_token });
    return normalised.user;
  }

  /** The signed-in user, from the server. */
  async me(signal?: AbortSignal): Promise<User> {
    return normaliseUser(await this.get<User>("/auth/me", { signal }));
  }

  /** Ends the session on the server (best effort) and on the phone (always). */
  async signOut(): Promise<void> {
    const held = await this.tokens();
    this.current = null;
    try {
      if (held)
        await this.send(
          "POST",
          "/auth/logout",
          { body: { refresh_token: held.refresh }, timeoutMs: 5000 },
          held.access,
        );
    } catch {
      // offline: the phone forgets the tokens anyway; the server session expires by itself
    } finally {
      await this.store.clear();
    }
  }
}
