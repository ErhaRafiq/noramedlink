import type { ComponentType } from "react";

import { openPatientScreen, stub } from "@/features/health/screens/screen-test-helpers";
import { emptyData } from "@/features/health/test-backend";
import type { FilePicker } from "../picker";
import { emptyReports, reportRoutes, type ReportsData } from "../test-backend";

/** A signed-in patient looking at one report screen, with the fake report endpoints behind it. */
export async function openReportScreen(
  Screen: ComponentType,
  data: ReportsData = emptyReports(),
  options: {
    picker?: FilePicker;
    route?: string;
    initialUrl?: string;
    extraRoutes?: Record<string, ComponentType>;
  } = {},
) {
  const routes = reportRoutes(data);
  const backend = await openPatientScreen(Screen, emptyData(), {
    extra: routes.extra,
    picker: options.picker,
    route: options.route,
    initialUrl: options.initialUrl,
    extraRoutes: { "reports/upload": stub("UPLOAD-PAGE"), reports: stub("REPORT-LIST"), ...options.extraRoutes },
  });
  return { backend, ...routes };
}

export const reportCalls = (
  backend: Awaited<ReturnType<typeof openReportScreen>>["backend"],
  method: string,
  path: string | RegExp,
) =>
  backend.calls.filter(
    (call) => call.method === method && (typeof path === "string" ? call.path === path : path.test(call.path)),
  );
