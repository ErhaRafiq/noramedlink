import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

type Props = {
  title: string;
  description?: string;
  icon: ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
};

/** A card that opens another screen. The whole card is the button. */
export function NavCard({ title, description, icon, onPress }: Props) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description ? `${title}. ${description}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Ionicons name={icon} size={24} color={colors.primary} />
      <View style={styles.text}>
        <Text variant="bodyMedium">{title}</Text>
        {description ? (
          <Text variant="small" tone="textMuted">
            {description}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    minHeight: 64,
  },
  text: { flex: 1, gap: 2 },
});
