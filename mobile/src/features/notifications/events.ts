import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/** What a tapped notification carries: a server notification (kind and id) or one of the phone's own medicine reminders. */
export type Tap = { kind: string | null; id: number | null; reminder: boolean; key: string };

/** What the app hears from notifications on this phone. Screens never touch expo-notifications directly. */
export interface PushEvents {
  onTap(listener: (tap: Tap) => void): () => void;
  /** The notification that opened the app from closed, if any. */
  lastTap(): Promise<Tap | null>;
  /** A notification arrived while the app is open. */
  onReceive(listener: () => void): () => void;
}

export function parseTap(data: unknown, key: string): Tap {
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    kind: typeof d.kind === "string" ? d.kind : null,
    id: typeof d.id === "number" ? d.id : null,
    reminder: typeof d.reminderId === "number",
    key,
  };
}

let handlerSet = false;
/** While the app is open a notification still shows as a banner (without sound), so a reminder is not missed. */
function showWhileOpen() {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export const deviceEvents: PushEvents = {
  onTap(listener) {
    if (Platform.OS === "web") return () => {};
    try {
      const sub = Notifications.addNotificationResponseReceivedListener((response) =>
        listener(parseTap(response.notification.request.content.data, response.notification.request.identifier)),
      );
      return () => sub.remove();
    } catch {
      return () => {};
    }
  },
  async lastTap() {
    if (Platform.OS === "web") return null;
    try {
      const response = await Notifications.getLastNotificationResponseAsync();
      if (!response) return null;
      return parseTap(response.notification.request.content.data, response.notification.request.identifier);
    } catch {
      return null;
    }
  },
  onReceive(listener) {
    if (Platform.OS === "web") return () => {};
    try {
      showWhileOpen();
      const sub = Notifications.addNotificationReceivedListener(() => listener());
      return () => sub.remove();
    } catch {
      return () => {};
    }
  },
};

/** For tests: lets a test send taps and arrivals by hand. */
export function fakeEvents() {
  const taps = new Set<(tap: Tap) => void>();
  const receives = new Set<() => void>();
  let last: Tap | null = null;
  const events: PushEvents & { tap(tap: Tap): void; arrive(): void; openedWith(tap: Tap | null): void } = {
    onTap(listener) {
      taps.add(listener);
      return () => taps.delete(listener);
    },
    async lastTap() {
      return last;
    },
    onReceive(listener) {
      receives.add(listener);
      return () => receives.delete(listener);
    },
    tap: (tap) => taps.forEach((l) => l(tap)),
    arrive: () => receives.forEach((l) => l()),
    openedWith: (tap) => {
      last = tap;
    },
  };
  return events;
}
