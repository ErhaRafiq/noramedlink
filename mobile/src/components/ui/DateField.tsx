import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Input } from "./Input";
import { Text } from "./Text";

type Props = {
  label: string;
  /** YYYY-MM-DD, or empty. */
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  helper?: string;
  maximumDate?: Date;
};

export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromIsoDate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : new Date(2000, 0, 1);
}

/** A date chosen with the phone's own date picker. The web preview has none, so it takes YYYY-MM-DD typed in. */
export function DateField({ label, value, onChange, error, helper, maximumDate = new Date() }: Props) {
  const colors = useTheme();
  const [open, setOpen] = useState(false);

  if (Platform.OS === "web") {
    return (
      <Input
        label={label}
        value={value}
        onChangeText={onChange}
        error={error}
        helper={helper ?? "YYYY-MM-DD"}
        placeholder="YYYY-MM-DD"
        keyboardType="numbers-and-punctuation"
      />
    );
  }

  function picked(event: DateTimePickerEvent, date?: Date) {
    setOpen(false); // Android closes its dialog itself; iOS is closed here
    if (event.type === "set" && date) onChange(toIsoDate(date));
  }

  return (
    <View style={styles.wrap}>
      <Text variant="label">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value || "not chosen"}`}
        onPress={() => setOpen(true)}
        style={[
          styles.box,
          { backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.borderStrong },
        ]}
      >
        <Text tone={value ? "text" : "textMuted"}>{value || "Choose a date"}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={fromIsoDate(value)}
          mode="date"
          display={Platform.OS === "ios" ? "spinner" : "default"}
          maximumDate={maximumDate}
          minimumDate={new Date(1900, 0, 1)}
          onChange={picked}
        />
      ) : null}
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
  box: {
    borderWidth: 1,
    borderRadius: Radius.control,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: Spacing.md,
  },
});
