import type { ComponentType } from "react";

import { openPatientScreen, stub } from "@/features/health/screens/screen-test-helpers";
import { emptyData } from "@/features/health/test-backend";
import type { DeviceLocation } from "../location";
import { emptyVisits, visitRoutes, type VisitData } from "../test-backend";

/** A signed-in patient looking at one home-visit or symptom screen, with the fake endpoints behind it. */
export async function openVisitScreen(
  Screen: ComponentType,
  data: VisitData = emptyVisits(),
  options: { route?: string; initialUrl?: string; location?: DeviceLocation } = {},
) {
  const routes = visitRoutes(data);
  const backend = await openPatientScreen(Screen, emptyData(), {
    extra: routes.extra,
    route: options.route,
    initialUrl: options.initialUrl,
    location: options.location,
    extraRoutes: {
      "doctors/home-visits/index": stub("VISITS-PAGE"),
      "doctors/home-visits/request": stub("REQUEST-PAGE"),
      "doctors/home-visits/[id]": stub("VISIT-PAGE"),
      "doctors/[id]/index": stub("DOCTOR-PAGE"),
      doctors: stub("DOCTORS-PAGE"),
    },
  });
  return { backend, ...routes };
}
