import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Button } from "./Button";
import { Text } from "./Text";

type Props = {
  icon?: ComponentProps<typeof Ionicons>["name"];
  title: string;
  description?: string;
  action?: { title: string; onPress: () => void };
};

/** What a screen shows when there is nothing to list yet, or when it could not load, with one clear next step. */
export function EmptyState({ icon = "document-text-outline", title, description, action }: Props) {
  const colors = useTheme();
  return (
    <View style={styles.box} accessibilityRole="summary">
      <Ionicons
        name={icon}
        size={40}
        color={colors.textMuted}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text variant="title" style={styles.centred}>
        {title}
      </Text>
      {description ? (
        <Text tone="textMuted" style={styles.centred}>
          {description}
        </Text>
      ) : null}
      {action ? <Button title={action.title} onPress={action.onPress} fullWidth={false} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.xxl, paddingHorizontal: Spacing.lg },
  centred: { textAlign: "center" },
});
