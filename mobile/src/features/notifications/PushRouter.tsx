import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";

import { useApi, useSession } from "@/session/session";
import { notificationsApi } from "./api";
import { useEvents } from "./events-context";
import { usePush } from "./push-context";
import { useRefreshNotifications } from "./queries";
import { routeFor } from "./route";
import type { Tap } from "./events";

/**
 * Opens the right screen when a notification is tapped (also when the tap is what opened the app), keeps the bell's number
 * fresh when one arrives, and registers this phone again for push if the signed-in person switched it on here.
 * It shows nothing.
 */
export function PushRouter() {
  const { state } = useSession();
  const api = useApi();
  const router = useRouter();
  const events = useEvents();
  const push = usePush();
  const refresh = useRefreshNotifications();
  const handled = useRef(new Set<string>());
  const role = state.status === "signedIn" ? state.user.role : null;
  const userId = state.status === "signedIn" ? state.user.id : null;

  useEffect(() => {
    if ((role !== "patient" && role !== "doctor") || userId === null) return undefined;
    const go = (tap: Tap) => {
      if (handled.current.has(tap.key)) return; // a tap is acted on once, however many times it is reported
      handled.current.add(tap.key);
      void refresh();
      if (tap.id !== null) void notificationsApi.read(api, tap.id).catch(() => undefined);
      if (tap.reminder) {
        if (role === "patient") router.push("/health/medicines");
        return;
      }
      const target = tap.kind ? routeFor(tap.kind, role) : null;
      router.push(target ?? "/notifications");
    };
    void events.lastTap().then((tap) => tap && go(tap));
    const stopTaps = events.onTap(go);
    const stopArrivals = events.onReceive(() => void refresh());
    void push.sync(api, userId);
    return () => {
      stopTaps();
      stopArrivals();
    };
  }, [role, userId, api, router, events, push, refresh]);

  return null;
}
