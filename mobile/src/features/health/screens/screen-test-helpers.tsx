import type { ComponentType } from "react";
import { Alert, Text } from "react-native";

import { renderScreen, WhenSignedIn } from "@/test-utils";
import type { ReminderNotifier } from "../notifier";
import type { FilePicker } from "@/features/reports/picker";
import type { PushEvents } from "@/features/notifications/events";
import type { PushService } from "@/features/notifications/push";
import type { DeviceLocation } from "@/features/visits/location";
import { patientBackend, type ExtraRoutes, type PatientData } from "../test-backend";

/** A signed-in patient looking at one screen, with the fake patient backend behind it. */
export async function openPatientScreen(
  Screen: ComponentType,
  data: PatientData,
  options: {
    notifier?: ReminderNotifier;
    picker?: FilePicker;
    location?: DeviceLocation;
    push?: PushService;
    events?: PushEvents;
    extraRoutes?: Record<string, ComponentType>;
    extra?: ExtraRoutes;
    /** Where the screen lives and the address to open, for screens that read the URL. */
    route?: string;
    initialUrl?: string;
  } = {},
) {
  const backend = patientBackend(data, options.extra);
  const Wrapped = () => (
    <WhenSignedIn>
      <Screen />
    </WhenSignedIn>
  );
  await renderScreen(Wrapped, backend, {
    tokens: { access: "a", refresh: "r" },
    notifier: options.notifier,
    picker: options.picker,
    location: options.location,
    push: options.push,
    events: options.events,
    extraRoutes: options.extraRoutes,
    route: options.route,
    initialUrl: options.initialUrl,
  });
  return backend;
}

export const stub = (label: string) =>
  function Stub() {
    return <Text>{label}</Text>;
  };

/** Makes the "are you sure?" dialog answer yes (presses the button marked destructive). */
export function confirmDialogs() {
  return jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
    buttons?.find((button) => button.style === "destructive")?.onPress?.();
  });
}

export const calls = (backend: Awaited<ReturnType<typeof openPatientScreen>>, method: string, path: string | RegExp) =>
  backend.calls.filter(
    (call) => call.method === method && (typeof path === "string" ? call.path === path : path.test(call.path)),
  );
