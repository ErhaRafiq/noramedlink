import { createContext, useContext, type ReactNode } from "react";

import { deviceEvents, type PushEvents } from "./events";

const EventsContext = createContext<PushEvents>(deviceEvents);

export function EventsProvider({ events, children }: { events: PushEvents; children: ReactNode }) {
  return <EventsContext.Provider value={events}>{children}</EventsContext.Provider>;
}

export function useEvents(): PushEvents {
  return useContext(EventsContext);
}
