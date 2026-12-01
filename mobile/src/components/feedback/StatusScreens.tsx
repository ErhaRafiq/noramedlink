import { ActivityIndicator } from "react-native";

import { EmptyState, Screen, Text } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";

export function LoadingScreen() {
  const colors = useTheme();
  return (
    <Screen scroll={false} center>
      <ActivityIndicator size="large" color={colors.primary} accessibilityLabel="Loading" />
    </Screen>
  );
}

/** A stored sign-in exists but the server did not answer. The person stays signed in; they can try again. */
export function UnavailableScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Screen scroll={false} center>
      <EmptyState
        icon="cloud-offline-outline"
        title="Cannot reach Nora MedLink"
        description={message}
        action={{ title: "Try again", onPress: onRetry }}
      />
    </Screen>
  );
}

export function ConfigErrorScreen({ problem }: { problem: string }) {
  return (
    <Screen center>
      <Text variant="title">The app is not set up</Text>
      <Text tone="textMuted">{problem}</Text>
    </Screen>
  );
}
