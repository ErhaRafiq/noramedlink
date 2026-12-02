import { StyleSheet, View } from "react-native";

import { useTheme } from "@/hooks/use-theme";
import type { ExplainResult } from "../types";

/**
 * Where a result sits against the app's general range: a bar with the usual range shaded and a marker at the value.
 * The words next to it carry the meaning; the bar is a picture of the same thing.
 */
export function ResultGauge({ gauge, label }: { gauge: NonNullable<ExplainResult["gauge"]>; label: string }) {
  const colors = useTheme();
  const span = gauge.max - gauge.min || 1;
  const pct = (value: number) => `${Math.min(100, Math.max(0, ((value - gauge.min) / span) * 100))}%` as const;
  const low = gauge.low ?? gauge.min;
  const high = gauge.high ?? gauge.max;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.track, { backgroundColor: colors.surfaceSoft, borderColor: colors.border }]}
    >
      <View
        style={[
          styles.band,
          {
            left: pct(low),
            width: `${Math.max(0, ((Math.min(high, gauge.max) - Math.max(low, gauge.min)) / span) * 100)}%`,
            backgroundColor: colors.border,
          },
        ]}
      />
      <View
        style={[
          styles.marker,
          { left: pct(gauge.value), backgroundColor: colors.primary, borderColor: colors.surface },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 14, borderRadius: 7, borderWidth: 1, justifyContent: "center", marginVertical: 6 },
  band: { position: "absolute", top: 0, bottom: 0, borderRadius: 7 },
  marker: { position: "absolute", width: 14, height: 14, borderRadius: 7, borderWidth: 2, marginLeft: -7, top: -2 },
});
