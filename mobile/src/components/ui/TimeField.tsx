import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Input } from "./Input";
import { Text } from "./Text";

type Props = {
  label: string;
  /** HH:MM (24 hour), or empty */ value: string;
  onChange: (value: string) => void;
  error?: string | null;
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function toDate(value: string): Date {
  const [h, m] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(Number.isFinite(h) ? h : 8, Number.isFinite(m) ? m : 0, 0, 0);
  return date;
}

/** A time of day chosen with the phone's own clock picker. The web preview takes HH:MM typed in. */
export function TimeField({ label, value, onChange, error }: Props) {
  const colors = useTheme();
  const [open, setOpen] = useState(false);

  if (Platform.OS === "web") {
    return (
      <Input
        label={label}
        value={value}
        onChangeText={onChange}
        error={error}
        placeholder="HH:MM"
        helper="24-hour time, for example 08:30"
      />
    );
  }

  function picked(event: DateTimePickerEvent, date?: Date) {
    setOpen(false);
    if (event.type === "set" && date) onChange(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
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
        <Text tone={value ? "text" : "textMuted"}>{value || "Choose a time"}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={toDate(value)}
          mode="time"
          is24Hour
          display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={picked}
        />
      ) : null}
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
  box: {
    borderWidth: 1,
    borderRadius: Radius.control,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: Spacing.md,
  },
});
