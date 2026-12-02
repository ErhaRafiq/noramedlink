import { Pressable, StyleSheet, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Text } from "./Text";

type Props<T extends string> = {
  label: string;
  options: { value: T; label: string }[];
  value: T | "";
  onChange: (value: T) => void;
  error?: string | null;
};

/** A few exclusive choices side by side (role, gender). Read by screen readers as a radio group. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, error }: Props<T>) {
  const colors = useTheme();
  return (
    <View style={styles.wrap}>
      <Text variant="label">{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[styles.row, { borderColor: error ? colors.danger : colors.borderStrong }]}
      >
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[
                styles.option,
                index > 0 && { borderLeftWidth: 1, borderLeftColor: colors.borderStrong },
                { backgroundColor: selected ? colors.primary : colors.surface },
              ]}
            >
              <Text variant="label" style={{ color: selected ? colors.onPrimary : colors.text }}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text variant="small" tone="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  row: { flexDirection: "row", borderWidth: 1, borderRadius: Radius.control, overflow: "hidden" },
  option: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: Spacing.sm },
});
