import { StyleSheet, View, type ViewProps } from "react-native";

import { CardShadow, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/** White, a soft pink edge and the website's card shadow. */
export function Card({ style, ...rest }: ViewProps) {
  const colors = useTheme();
  return (
    <View {...rest} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]} />
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.lg, gap: Spacing.sm, ...CardShadow },
});
