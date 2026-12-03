import { Stack } from "expo-router";

import { LoadingScreen, UnavailableScreen } from "@/components/feedback/StatusScreens";
import { LockScreen } from "@/features/auth/LockScreen";
import { OfflineCacheSync } from "@/components/OfflineCacheSync";
import { PushRouter } from "@/features/notifications/PushRouter";
import { useSession } from "@/session/session";

/**
 * The sign-in guard. A route inside a `Stack.Protected` whose guard is false does not exist for the router: it cannot be
 * opened by a link, a back gesture or a typed address. Each role gets only its own area.
 */
export function Gate() {
  const { state, retry } = useSession();
  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "locked") return <LockScreen />;
  if (state.status === "unavailable") return <UnavailableScreen message={state.message} onRetry={retry} />;

  const role = state.status === "signedIn" ? state.user.role : null;
  return (
    <>
      {role === "patient" || role === "doctor" ? <PushRouter /> : null}
      {role === "patient" ? <OfflineCacheSync /> : null}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="verify-email" />
        <Stack.Protected guard={role === null}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={role === "patient"}>
          <Stack.Screen name="(patient)" />
        </Stack.Protected>
        <Stack.Protected guard={role === "doctor"}>
          <Stack.Screen name="(doctor)" />
        </Stack.Protected>
        <Stack.Protected guard={role === "patient" || role === "doctor"}>
          <Stack.Screen
            name="notifications"
            options={{ headerShown: true, title: "Notifications", headerBackTitle: "Back" }}
          />
        </Stack.Protected>
        <Stack.Protected guard={role === "admin"}>
          <Stack.Screen name="admin-web-only" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
