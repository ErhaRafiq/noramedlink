import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Slot } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { ComponentType, ReactNode } from "react";
import { Text } from "react-native";

import type { Biometrics } from "@/lib/biometrics";
import { memoryTokenStore, type Tokens } from "@/lib/api/token-store";
import { fakeNotifier, type ReminderNotifier } from "@/features/health/notifier";
import { NotifierProvider } from "@/features/health/notifier-context";
import { fakePicker, type FilePicker } from "@/features/reports/picker";
import { PickerProvider } from "@/features/reports/picker-context";
import { fakeLocation, type DeviceLocation } from "@/features/visits/location";
import { LocationProvider } from "@/features/visits/location-context";
import { fakeEvents, type PushEvents } from "@/features/notifications/events";
import { EventsProvider } from "@/features/notifications/events-context";
import { fakePush, type PushService } from "@/features/notifications/push";
import { PushProvider } from "@/features/notifications/push-context";
import { SessionProvider, useSession } from "@/session/session";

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

/** No fingerprint hardware: the default in tests, so they never wait on a biometric prompt. */
const idleBiometrics: Biometrics = {
  isAvailable: async () => false,
  authenticate: async () => false,
  isEnabled: async () => false,
  setEnabled: async () => {},
};

/**
 * A stand-in for FormData that keeps what was appended. On a phone a file part is `{ uri, name, type }`, which Node's
 * FormData (used by the tests) would turn into text. Install it with `useRecordingFormData()`.
 */
export class RecordingFormData {
  parts: [string, unknown][] = [];
  append(key: string, value: unknown) {
    this.parts.push([key, value]);
  }
}

export function useRecordingFormData() {
  const original = globalThis.FormData;
  beforeAll(() => {
    globalThis.FormData = RecordingFormData as never;
  });
  afterAll(() => {
    globalThis.FormData = original;
  });
}

export type Answer = { status: number; body?: unknown };

/** A fake backend for tests: `handler` answers each call by method and path; the calls are recorded. */
export function fakeBackend(handler: (method: string, path: string, body: unknown, query: URLSearchParams) => Answer) {
  const calls: { method: string; path: string; body: unknown; auth: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    const path = parsed.pathname;
    const body =
      init.body instanceof RecordingFormData
        ? Object.fromEntries(init.body.parts)
        : init.body
          ? JSON.parse(String(init.body))
          : undefined;
    const headers = init.headers as Record<string, string>;
    calls.push({ method: init.method ?? "GET", path, body, auth: headers.Authorization ?? null });
    const answer = handler(init.method ?? "GET", path, body, parsed.searchParams);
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
  biometrics,
  lockAfterMs,
  notifier,
  picker,
  location,
  push,
  events,
}: {
  children: ReactNode;
  backend: ReturnType<typeof fakeBackend>;
  tokens?: Tokens | null;
  store?: ReturnType<typeof memoryTokenStore>;
  biometrics?: Biometrics;
  lockAfterMs?: number;
  notifier?: ReminderNotifier;
  picker?: FilePicker;
  location?: DeviceLocation;
  push?: PushService;
  events?: PushEvents;
}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <SessionProvider
        baseUrl="http://api.test"
        tokens={store ?? memoryTokenStore(tokens)}
        fetchImpl={backend.fetchImpl}
        biometrics={biometrics ?? idleBiometrics}
        lockAfterMs={lockAfterMs}
      >
        <NotifierProvider notifier={notifier ?? fakeNotifier()}>
          <PickerProvider picker={picker ?? fakePicker()}>
            <LocationProvider location={location ?? fakeLocation({ kind: "unavailable" })}>
              <PushProvider push={push ?? fakePush()}>
                <EventsProvider events={events ?? fakeEvents()}>{children}</EventsProvider>
              </PushProvider>
            </LocationProvider>
          </PickerProvider>
        </NotifierProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

/** Renders its children only while someone is signed in, so a screen that needs a user can be tested alone. */
export function WhenSignedIn({ children }: { children: ReactNode }) {
  const { state } = useSession();
  return state.status === "signedIn" ? <>{children}</> : <Text>NOT-SIGNED-IN</Text>;
}

/**
 * Renders one screen inside a real router (so links and params work), with the app's providers and a fake backend.
 * `route` is where the screen lives, for screens that read the URL (for example "verify-email").
 */
export async function renderScreen(
  Screen: ComponentType,
  backend: ReturnType<typeof fakeBackend>,
  options: {
    tokens?: Tokens | null;
    initialUrl?: string;
    route?: string;
    biometrics?: Biometrics;
    notifier?: ReminderNotifier;
    picker?: FilePicker;
    location?: DeviceLocation;
    push?: PushService;
    events?: PushEvents;
    /** More routes, as stubs, so a screen can navigate to them: { "health/record": () => <Text>RECORD</Text> }. */
    extraRoutes?: Record<string, ComponentType>;
  } = {},
) {
  const route = options.route ?? "index";
  return renderRouter(
    {
      _layout: function Layout() {
        return (
          <AppUnderTest
            backend={backend}
            tokens={options.tokens ?? null}
            biometrics={options.biometrics}
            notifier={options.notifier}
            picker={options.picker}
            location={options.location}
            push={options.push}
            events={options.events}
          >
            <Slot />
          </AppUnderTest>
        );
      },
      ...options.extraRoutes,
      [route]: Screen, // last, so the screen under test is never replaced by a stub with the same name
      "sign-in": function SignInStub() {
        return <Text>SIGN-IN-STUB</Text>;
      },
    },
    { initialUrl: options.initialUrl ?? `/${route === "index" ? "" : route}` },
  );
}
