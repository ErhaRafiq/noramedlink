import { createContext, useContext, type ReactNode } from "react";

import { devicePush, type PushService } from "./push";

const PushContext = createContext<PushService>(devicePush);

export function PushProvider({ push, children }: { push: PushService; children: ReactNode }) {
  return <PushContext.Provider value={push}>{children}</PushContext.Provider>;
}

export function usePush(): PushService {
  return useContext(PushContext);
}
