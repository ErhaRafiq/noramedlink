import { StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Chip, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { openDays } from "../logic";
import { useSlots } from "../queries";
import { clinicDay, clinicTime, relativeDay } from "../time";

/** Choose a day, then a time. Times are clinic time (PKT); a day with no free time is not offered. */
export function SlotPicker({
  doctorId,
  day,
  onDay,
  selected,
  onSelect,
}: {
  doctorId: number;
  day: string | null;
  onDay: (day: string) => void;
  selected: string | null;
  onSelect: (start: string) => void;
}) {
  const query = useSlots(doctorId);
  return (
    <Async query={query}>
      {(slots) => {
        const days = openDays(slots);
        if (days.length === 0)
          return (
            <Text tone="textMuted">No open times in the next 2 weeks. Try again later, or choose another doctor.</Text>
          );
        const current = days.find((d) => d.day === day) ?? days[0];
        return (
          <View style={styles.group}>
            <Text variant="label">Day</Text>
            <View style={styles.chips}>
              {days.map((d) => (
                <Chip
                  key={d.day}
                  label={`${relativeDay(`${d.day}T12:00:00+05:00`)} (${d.open.length})`}
                  selected={d.day === current.day}
                  onPress={() => onDay(d.day)}
                />
              ))}
            </View>
            <Text
              variant="label"
              accessibilityRole="header"
            >{`Times on ${clinicDay(current.open[0].start)} (PKT)`}</Text>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`Times on ${current.day}`}>
              {current.open.map((slot) => (
                <Chip
                  key={slot.start}
                  label={clinicTime(slot.start)}
                  selected={selected === slot.start}
                  onPress={() => onSelect(slot.start)}
                />
              ))}
            </View>
          </View>
        );
      }}
    </Async>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
