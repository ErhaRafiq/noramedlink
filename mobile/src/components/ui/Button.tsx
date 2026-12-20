import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { GradientFill } from "./GradientFill";
import { Text } from "./Text";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

type Props = Omit<PressableProps, "children"> & {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  fullWidth?: boolean;
  /** A smaller button for a header or a row. Still at least 44 points high. */
  compact?: boolean;
};

const EDGE = 4; // the 3D bottom edge, as on the website's buttons

/**
 * The website's buttons: a pill. The primary one is the rose gradient with a darker bottom edge that it presses down
 * onto; the others are white with a soft edge. At least 48 points high (44 when compact), so it is easy to hit.
 * While `loading` it ignores presses (no double submit).
 */
export function Button({
  title,
  variant = "primary",
  loading = false,
  disabled,
  fullWidth = true,
  compact = false,
  onPress,
  style,
  ...rest
}: Props) {
  const colors = useTheme();
  const blocked = disabled || loading;
  const look = {
    primary: { fg: colors.onPrimary, border: "transparent", edge: colors.primaryDark },
    secondary: { fg: colors.text, border: colors.borderButton, edge: colors.border },
    danger: { fg: colors.danger, border: colors.danger, edge: colors.border },
    ghost: { fg: colors.primary, border: "transparent", edge: "transparent" },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      style={(state) => [
        fullWidth ? styles.full : styles.auto,
        { opacity: blocked ? 0.55 : 1 },
        typeof style === "function" ? style(state) : style,
      ]}
      {...rest}
    >
      {({ pressed }) => (
        <View style={[styles.edge, { backgroundColor: look.edge, paddingBottom: variant === "ghost" ? 0 : EDGE }]}>
          <View
            style={[
              styles.face,
              {
                minHeight: compact ? 44 : 48,
                borderColor: look.border,
                borderWidth: variant === "primary" || variant === "ghost" ? 0 : 1,
                backgroundColor: variant === "primary" || variant === "ghost" ? "transparent" : colors.surface,
                transform: [{ translateY: pressed && variant !== "ghost" ? EDGE - 1 : 0 }],
                paddingHorizontal: compact ? Spacing.md : Spacing.lg,
              },
            ]}
          >
            {variant === "primary" ? <GradientFill /> : null}
            {loading ? (
              <ActivityIndicator color={look.fg} />
            ) : (
              <Text variant="bodyMedium" style={[styles.title, { color: look.fg }]}>
                {title}
              </Text>
            )}
          </View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  edge: { borderRadius: Radius.pill },
  face: { borderRadius: Radius.pill, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  title: { fontFamily: "Nunito_700Bold" },
  full: { alignSelf: "stretch" },
  auto: { alignSelf: "flex-start" },
});
