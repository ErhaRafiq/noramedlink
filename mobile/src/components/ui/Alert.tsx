import { StyleSheet, View } from "react-native";

import { Radius, Spacing, type ColorName } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

export type AlertTone = "error" | "info" | "success" | "warning";

const TONE: Record<AlertTone, ColorName> = { error: "danger", info: "primary", success: "success", warning: "warning" };

/** A message that screen readers announce at once (errors) or politely (the rest). */
export function Alert({ tone = "info", title, children }: { tone?: AlertTone; title?: string; children: string }) {
  const colors = useTheme();
  const accent = colors[TONE[tone]];
  return (
    <View
      accessible
      accessibilityRole={tone === "error" ? "alert" : undefined}
      accessibilityLiveRegion={tone === "error" ? "assertive" : "polite"}
      style={[styles.box, { borderColor: accent, backgroundColor: colors.surface }]}
    >
      {title ? (
        <Text variant="label" style={{ color: accent }}>
          {title}
        </Text>
      ) : null}
      <Text variant="small">{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderLeftWidth: 4, borderRadius: Radius.control, padding: Spacing.md, gap: Spacing.xs },
});
