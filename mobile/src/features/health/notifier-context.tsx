import { createContext, useContext, type ReactNode } from "react";

import { deviceNotifier, type ReminderNotifier } from "./notifier";

const NotifierContext = createContext<ReminderNotifier>(deviceNotifier);

export function NotifierProvider({ notifier, children }: { notifier: ReminderNotifier; children: ReactNode }) {
  return <NotifierContext.Provider value={notifier}>{children}</NotifierContext.Provider>;
}

export function useNotifier(): ReminderNotifier {
  return useContext(NotifierContext);
}
