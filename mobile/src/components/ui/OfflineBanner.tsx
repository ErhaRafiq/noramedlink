import NetInfo from "@react-native-community/netinfo";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

/** A thin bar at the top while the phone has no internet. It disappears by itself when the connection returns. */
export function OfflineBanner() {
  const colors = useTheme();
  const [offline, setOffline] = useState(false);

  useEffect(
    () =>
      NetInfo.addEventListener((state) =>
        setOffline(state.isConnected === false || state.isInternetReachable === false),
      ),
    [],
  );

  if (!offline) return null;
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.bar, { backgroundColor: colors.warning }]}
    >
      <Text variant="caption" style={{ color: colors.background }}>
        You are offline. You see what was last saved on this phone, which may be out of date.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingVertical: Spacing.xs, paddingHorizontal: Spacing.lg, alignItems: "center" },
});
