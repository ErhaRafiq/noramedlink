import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useUnread } from "./queries";

/** A small bell with the unread count, for the top corner of a screen. The full "Notifications" button stays elsewhere. */
export function BellIcon() {
  const router = useRouter();
  const colors = useTheme();
  const count = useUnread().data ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      onPress={() => router.push("/notifications")}
      style={[styles.button, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Ionicons name="notifications-outline" size={22} color={colors.text} />
      {count > 0 ? (
        <View style={[styles.dot, { backgroundColor: colors.primary }]}>
          <Text variant="caption" style={{ color: colors.onPrimary, fontSize: 11, lineHeight: 14 }}>
            {count > 9 ? "9+" : String(count)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  dot: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
});
