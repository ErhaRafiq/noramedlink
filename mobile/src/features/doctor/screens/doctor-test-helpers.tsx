import type { ComponentType } from "react";

import { openPatientScreen, stub } from "@/features/health/screens/screen-test-helpers";
import { emptyData } from "@/features/health/test-backend";
import type { DeviceLocation } from "@/features/visits/location";
import { doctorRoutes, emptyDoctor, type DoctorData } from "../test-backend";

/** A signed-in user looking at one doctor screen, with the fake doctor endpoints behind it. */
export async function openDoctorScreen(
  Screen: ComponentType,
  data: DoctorData = emptyDoctor(),
  options: {
    route?: string;
    initialUrl?: string;
    location?: DeviceLocation;
    extraRoutes?: Record<string, ComponentType>;
  } = {},
) {
  const routes = doctorRoutes(data);
  const backend = await openPatientScreen(Screen, emptyData(), {
    extra: routes.extra,
    route: options.route,
    initialUrl: options.initialUrl,
    location: options.location,
    extraRoutes: {
      "patients/index": stub("PATIENTS-PAGE"),
      "patients/[id]/index": stub("RECORD-PAGE"),
      "patients/[id]/prescribe": stub("PRESCRIBE-PAGE"),
      "visits/settings": stub("SETTINGS-PAGE"),
      ...options.extraRoutes,
    },
  });
  return { backend, ...routes };
}
