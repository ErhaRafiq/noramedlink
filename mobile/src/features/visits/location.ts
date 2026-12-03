import * as Location from "expo-location";

import type { Place } from "./types";

export type LocationResult =
  { kind: "found"; place: Place } | { kind: "denied" } | { kind: "unavailable" } | { kind: "failed" };

/** Where the patient is. Everything the request screen needs from the phone's location goes through this interface. */
export interface DeviceLocation {
  current(): Promise<LocationResult>;
}

export const deviceLocation: DeviceLocation = {
  async current() {
    try {
      if (!(await Location.hasServicesEnabledAsync())) return { kind: "unavailable" };
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return { kind: "denied" };
      // Balanced accuracy is enough to find doctors within a few kilometres, and uses less battery than the best.
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return {
        kind: "found",
        place: {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_m: position.coords.accuracy ?? null,
          source: "device",
        },
      };
    } catch {
      return { kind: "failed" };
    }
  },
};

/** For tests. */
export function fakeLocation(answer: LocationResult): DeviceLocation {
  return { current: async () => answer };
}
