import type { ComponentType } from "react";

import { openPatientScreen, stub } from "@/features/health/screens/screen-test-helpers";
import { emptyData } from "@/features/health/test-backend";
import { careRoutes, emptyCare, type CareData } from "../test-backend";

/** A signed-in patient looking at one care screen, with the fake doctor, appointment and payment endpoints behind it. */
export async function openCareScreen(
  Screen: ComponentType,
  data: CareData = emptyCare(),
  options: { route?: string; initialUrl?: string; extraRoutes?: Record<string, ComponentType> } = {},
) {
  const routes = careRoutes(data);
  const backend = await openPatientScreen(Screen, emptyData(), {
    extra: routes.extra,
    route: options.route,
    initialUrl: options.initialUrl,
    extraRoutes: {
      "doctors/[id]/index": stub("DOCTOR-PAGE"),
      "doctors/[id]/book": stub("BOOK-PAGE"),
      "doctors/my-appointments/index": stub("APPOINTMENTS-PAGE"),
      "doctors/my-appointments/[id]/move": stub("MOVE-PAGE"),
      "doctors/my-appointments/[id]/rate": stub("RATE-PAGE"),
      "doctors/payments/index": stub("PAYMENTS-PAGE"),
      "doctors/payments/pay": stub("PAY-PAGE"),
      "doctors/payments/[id]": stub("RECEIPT-PAGE"),
      doctors: stub("DOCTORS-PAGE"),
      ...options.extraRoutes,
    },
  });
  return { backend, ...routes };
}

export const careCalls = (
  backend: Awaited<ReturnType<typeof openCareScreen>>["backend"],
  method: string,
  path: string | RegExp,
) =>
  backend.calls.filter(
    (call) => call.method === method && (typeof path === "string" ? call.path === path : path.test(call.path)),
  );
