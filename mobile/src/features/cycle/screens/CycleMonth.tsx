import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Button, Card, Text } from "@/components/ui";
import { Radius } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { monthKey, shiftMonth } from "../logic";
import { useCycleCalendar } from "../queries";
import type { CycleCalendarDay } from "../types";

function describe(day: CycleCalendarDay): string {
  const parts = [day.day];
  if (day.period) parts.push("period");
  if (day.predicted_period) parts.push("predicted period");
  if (day.ovulation) parts.push("estimated ovulation");
  else if (day.fertile) parts.push("fertile window");
  if (day.logged) parts.push("logged");
  return parts.join(", ");
}

function title(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Date(year, number - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** A month grid (Monday first). Tap a day to log it. Colour is never the only sign: the label says it too. */
export function CycleMonth({ selected, onSelect }: { selected: string; onSelect: (day: string) => void }) {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const query = useCycleCalendar(month);
  const colors = useTheme();
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  function background(day: CycleCalendarDay): string {
    if (day.period) return colors.danger;
    if (day.ovulation) return colors.primary;
    if (day.fertile) return colors.surfaceSoft;
    return colors.surface;
  }

  return (
    <Card accessibilityLabel="Calendar">
      <View style={styles.header}>
        <Button
          title="Back"
          variant="ghost"
          fullWidth={false}
          accessibilityLabel="Previous month"
          onPress={() => setMonth(shiftMonth(month, -1))}
        />
        <Text variant="title">{title(month)}</Text>
        <Button
          title="Next"
          variant="ghost"
          fullWidth={false}
          accessibilityLabel="Next month"
          onPress={() => setMonth(shiftMonth(month, 1))}
        />
      </View>
      <Async query={query}>
        {(data) => {
          const [year, number] = month.split("-").map(Number);
          const lead = (new Date(year, number - 1, 1).getDay() + 6) % 7;
          return (
            <>
              <View style={styles.grid}>
                {Array.from({ length: lead }).map((_, index) => (
                  <View key={`lead-${index}`} style={styles.cell} />
                ))}
                {data.days.map((day) => (
                  <Pressable
                    key={day.day}
                    accessibilityRole="button"
                    accessibilityLabel={describe(day)}
                    accessibilityState={{ selected: selected === day.day, disabled: day.day > todayIso }}
                    disabled={day.day > todayIso}
                    onPress={() => onSelect(day.day)}
                    style={[
                      styles.cell,
                      styles.day,
                      {
                        backgroundColor: background(day),
                        borderColor:
                          selected === day.day ? colors.primary : day.predicted_period ? colors.danger : colors.border,
                        borderStyle: day.predicted_period && !day.period ? "dashed" : "solid",
                        borderWidth: selected === day.day ? 2 : 1,
                        opacity: day.day > todayIso ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Text variant="small" style={day.period ? { color: colors.onPrimary } : undefined}>
                      {Number(day.day.slice(8))}
                    </Text>
                    {day.logged ? (
                      <View style={[styles.dot, { backgroundColor: day.period ? colors.onPrimary : colors.text }]} />
                    ) : null}
                  </Pressable>
                ))}
              </View>
              <Text variant="caption" tone="textMuted">
                Filled red: logged period. Dashed red: predicted period. Shaded: fertile window. Blue: estimated
                ovulation. Dot: day logged.
              </Text>
              {data.paused ? (
                <Text variant="caption" tone="textMuted">
                  Predictions are paused while your profile says you are pregnant.
                </Text>
              ) : null}
            </>
          );
        }}
      </Async>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 2 },
  day: { alignItems: "center", justifyContent: "center", borderRadius: Radius.control },
  dot: { position: "absolute", bottom: 4, width: 4, height: 4, borderRadius: 2 },
});
