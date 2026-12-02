import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";

/** The brand mark, name and a line under it, at the top of every signed-out screen. */
export function AuthHeader({ subtitle }: { subtitle: string }) {
  return (
    <View style={styles.brand}>
      <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no">
        <View style={[styles.bar, styles.vertical]} />
        <View style={[styles.bar, styles.horizontal]} />
      </View>
      <Text variant="heading" accessibilityRole="header">
        Nora MedLink
      </Text>
      <Text tone="textMuted" style={styles.centred}>
        {subtitle}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: "center", gap: Spacing.sm },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563EB",
  },
  bar: { position: "absolute", backgroundColor: "#FFFFFF", borderRadius: 4 },
  vertical: { width: 10, height: 30 },
  horizontal: { width: 30, height: 10 },
  centred: { textAlign: "center" },
});
