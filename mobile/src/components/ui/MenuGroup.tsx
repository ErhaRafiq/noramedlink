import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

export type MenuItem = {
  icon: ComponentProps<typeof Ionicons>["name"];
  title: string;
  description?: string;
  onPress: () => void;
  /** A small count or word at the right, such as "2 new". */
  badge?: string;
};

/** Several links in one rounded card, separated by thin lines: lighter than a card per link. */
export function MenuGroup({ items }: { items: MenuItem[] }) {
  const colors = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {items.map((item, i) => (
        <Pressable
          key={item.title}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}${item.description ? `. ${item.description}` : ""}${item.badge ? `. ${item.badge}` : ""}`}
          onPress={item.onPress}
          style={({ pressed }) => [
            styles.row,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
            { backgroundColor: pressed ? colors.surfaceSoft : "transparent" },
          ]}
        >
          <View style={[styles.icon, { backgroundColor: colors.surfaceSoft }]}>
            <Ionicons name={item.icon} size={20} color={colors.primary} />
          </View>
          <View style={styles.text}>
            <Text variant="bodyMedium">{item.title}</Text>
            {item.description ? (
              <Text variant="small" tone="textMuted" numberOfLines={2}>
                {item.description}
              </Text>
            ) : null}
          </View>
          {item.badge ? (
            <Text variant="caption" tone="primary">
              {item.badge}
            </Text>
          ) : null}
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: Radius.card, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    minHeight: 60,
    paddingVertical: Spacing.sm,
  },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 2 },
});
