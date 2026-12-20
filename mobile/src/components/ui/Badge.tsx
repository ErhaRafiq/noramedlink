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
    <View
      style={[
        styles.badge,
        {
          borderColor: tone === "neutral" ? colors.border : `${colors[TONE[tone]]}55`,
          backgroundColor: tone === "neutral" ? colors.surfaceSoft : `${colors[TONE[tone]]}1F`, // the tone, faintly, as on the website
        },
      ]}
    >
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
    paddingHorizontal: Spacing.md,
    paddingVertical: 3,
  },
});
