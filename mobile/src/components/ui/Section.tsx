import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { Text } from "./Text";

/** A titled group on a screen, so a long page reads as a few sections instead of one pile of cards. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section} accessibilityLabel={title}>
      <Text variant="title" style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ section: { gap: Spacing.sm }, title: { fontSize: 18, lineHeight: 24 } });
