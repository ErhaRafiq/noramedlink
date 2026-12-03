import { createContext, useContext, type ReactNode } from "react";

import { deviceLocation, type DeviceLocation } from "./location";

const LocationContext = createContext<DeviceLocation>(deviceLocation);

export function LocationProvider({ location, children }: { location: DeviceLocation; children: ReactNode }) {
  return <LocationContext.Provider value={location}>{children}</LocationContext.Provider>;
}

export function useDeviceLocation(): DeviceLocation {
  return useContext(LocationContext);
}
