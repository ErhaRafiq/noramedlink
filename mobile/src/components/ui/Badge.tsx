import { StyleSheet, View } from "react-native";

import { Radius, Spacing, type ColorName } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

const TONE: Record<BadgeTone, ColorName> = {
  neutral: "textMuted",
  info: "primary",
  success: "success",
  warning: "warning",
  danger: "danger",
};

/** A short status. The word carries the meaning; the colour only backs it up. */
export function Badge({ label, tone = "neutral" }: { label: string; tone?: BadgeTone }) {
  const colors = useTheme();
  return (
    <View style={[styles.badge, { borderColor: colors[TONE[tone]], backgroundColor: colors.surfaceSoft }]}>
      <Text variant="caption" style={{ color: colors[TONE[tone]] }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
});
