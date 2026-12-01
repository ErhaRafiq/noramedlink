import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import NetInfo from "@react-native-community/netinfo";
import { AppState, Platform } from "react-native";

import { isApiError, type ApiErrorKind } from "./api/errors";

/** Failures that trying again cannot fix: the answer will be the same. */
const FINAL: ApiErrorKind[] = ["unauthorized", "forbidden", "notFound", "validation", "conflict", "rateLimited"];

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && FINAL.includes(error.kind)) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 30_000, gcTime: 5 * 60_000, refetchOnReconnect: true },
      mutations: { retry: false },
    },
  });
}

/** Connects the query cache to the phone: pause while offline, refresh when the app comes back to the front. */
export function wireQueryManagers(): () => void {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(state.isConnected !== false && state.isInternetReachable !== false)),
  );
  const subscription = AppState.addEventListener("change", (status) => {
    if (Platform.OS !== "web") focusManager.setFocused(status === "active");
  });
  return () => subscription.remove();
}
