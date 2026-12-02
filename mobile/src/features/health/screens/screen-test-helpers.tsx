import type { ComponentType } from "react";
import { Alert, Text } from "react-native";

import { renderScreen, WhenSignedIn } from "@/test-utils";
import type { ReminderNotifier } from "../notifier";
import { patientBackend, type PatientData } from "../test-backend";

/** A signed-in patient looking at one screen, with the fake patient backend behind it. */
export async function openPatientScreen(
  Screen: ComponentType,
  data: PatientData,
  options: { notifier?: ReminderNotifier; extraRoutes?: Record<string, ComponentType> } = {},
) {
  const backend = patientBackend(data);
  const Wrapped = () => (
    <WhenSignedIn>
      <Screen />
    </WhenSignedIn>
  );
  await renderScreen(Wrapped, backend, { tokens: { access: "a", refresh: "r" }, ...options });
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
