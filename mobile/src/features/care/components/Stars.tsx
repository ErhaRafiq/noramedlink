import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/** A rating shown as stars (not interactive). The words next to it say the same thing. */
export function Stars({ value }: { value: number }) {
  const colors = useTheme();
  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={value >= n - 0.25 ? "star" : value >= n - 0.75 ? "star-half" : "star-outline"}
          size={14}
          color={colors.warning}
        />
      ))}
    </View>
  );
}

/** Choose 1 to 5 stars. Each star is a button with its own words, for screen readers. */
export function StarInput({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const colors = useTheme();
  return (
    <View style={styles.input} accessibilityRole="radiogroup" accessibilityLabel="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole="radio"
          accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`}
          accessibilityState={{ checked: value === n, disabled }}
          onPress={() => onChange(n)}
          disabled={disabled}
          hitSlop={4}
          style={styles.star}
        >
          <Ionicons name={value >= n ? "star" : "star-outline"} size={32} color={colors.warning} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 2 },
  input: { flexDirection: "row", gap: Spacing.xs },
  star: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
