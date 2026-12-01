import { ActivityIndicator, Pressable, StyleSheet, type PressableProps } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

type Props = Omit<PressableProps, "children"> & {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  fullWidth?: boolean;
};

/** At least 48 points high, so it is easy to hit. While `loading` it ignores presses (no double submit). */
export function Button({
  title,
  variant = "primary",
  loading = false,
  disabled,
  fullWidth = true,
  onPress,
  style,
  ...rest
}: Props) {
  const colors = useTheme();
  const blocked = disabled || loading;
  const look = {
    primary: { bg: colors.primary, fg: colors.onPrimary, border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
    danger: { bg: colors.surface, fg: colors.danger, border: colors.danger },
    ghost: { bg: "transparent", fg: colors.primary, border: "transparent" },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={(state) => [
        styles.base,
        { backgroundColor: look.bg, borderColor: look.border, opacity: blocked ? 0.55 : state.pressed ? 0.85 : 1 },
        fullWidth ? styles.full : styles.auto,
        typeof style === "function" ? style(state) : style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={look.fg} />
      ) : (
        <Text variant="bodyMedium" style={{ color: look.fg }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    borderRadius: Radius.control,
    borderWidth: 1,
    paddingHorizontal: Spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  full: { alignSelf: "stretch" },
  auto: { alignSelf: "flex-start" },
});
