import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { memoryTokenStore, type Tokens } from "@/lib/api/token-store";
import { SessionProvider } from "@/session/session";

export const USER = {
  id: 7,
  full_name: "Test Person",
  email: "test@example.com",
  role: "PATIENT",
  phone: "03000000000",
  is_email_verified: true,
  is_identity_verified: false,
  verification_status: "none",
};

export type Answer = { status: number; body?: unknown };

/** A fake backend for tests: `handler` answers each call by method and path; the calls are recorded. */
export function fakeBackend(handler: (method: string, path: string, body: unknown) => Answer) {
  const calls: { method: string; path: string; body: unknown; auth: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const headers = init.headers as Record<string, string>;
    calls.push({ method: init.method ?? "GET", path, body, auth: headers.Authorization ?? null });
    const answer = handler(init.method ?? "GET", path, body);
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

export function tokenReply(role = "PATIENT") {
  return {
    status: 200,
    body: { access_token: "A2", refresh_token: "R2", token_type: "bearer", user: { ...USER, role } },
  };
}

/** The app's providers around `children`, with a fake backend and an in-memory token store. */
export function AppUnderTest({
  children,
  backend,
  tokens = null,
  store,
}: {
  children: ReactNode;
  backend: ReturnType<typeof fakeBackend>;
  tokens?: Tokens | null;
  store?: ReturnType<typeof memoryTokenStore>;
}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <SessionProvider
        baseUrl="http://api.test"
        tokens={store ?? memoryTokenStore(tokens)}
        fetchImpl={backend.fetchImpl}
      >
        {children}
      </SessionProvider>
    </QueryClientProvider>
  );
}
