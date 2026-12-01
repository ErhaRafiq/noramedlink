import { useState, type ComponentRef, type Ref } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { FontSize, Fonts, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

/** What a ref to the field points at; has focus(), blur() and so on. */
export type InputHandle = ComponentRef<typeof TextInput>;

type Props = Omit<TextInputProps, "style"> & {
  label: string;
  error?: string | null;
  helper?: string;
  /** The text input itself, to move focus to it (React 19 passes `ref` like any prop). */
  ref?: Ref<InputHandle>;
};

/** A labelled field. A password field gets a Show/Hide button. The label is also the screen reader's name for it. */
export function Input({ label, error, helper, secureTextEntry, ref, ...rest }: Props) {
  const colors = useTheme();
  const [hidden, setHidden] = useState(true);
  const isPassword = !!secureTextEntry;
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      <Text variant="label">{label}</Text>
      <View
        style={[
          styles.box,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : focused ? colors.primary : colors.borderStrong,
          },
        ]}
      >
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={isPassword && hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxFontSizeMultiplier={1.6}
          {...rest}
          style={[styles.input, { color: colors.text }]}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
            onPress={() => setHidden((value) => !value)}
            hitSlop={8}
            style={styles.toggle}
          >
            <Text variant="label" tone="primary">
              {hidden ? "Show" : "Hide"}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : helper ? (
        <Text variant="small" tone="textMuted">
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  box: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: Radius.control, minHeight: 48 },
  input: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontFamily: Fonts.regular,
    fontSize: FontSize.body,
  },
  toggle: { paddingHorizontal: Spacing.md, minHeight: 44, justifyContent: "center" },
});
