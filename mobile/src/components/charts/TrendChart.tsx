import { StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from "react-native-svg";

import { Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { domainOf, linePoints, ticks, xAt, yAt, type Plot } from "./chart-math";

export type Series = { name: string; values: (number | null)[]; tone: "primary" | "muted" };

type Props = {
  title: string;
  unit: string;
  labels: string[];
  series: Series[];
  /** A sentence for screen readers: what the chart shows and the latest value. */
  summary: string;
  height?: number;
};

const PLOT: Omit<Plot, "width" | "height"> = { left: 34, right: 8, top: 8, bottom: 22 };

/** A quiet line chart: a few gridlines, one or two lines, first and last date. It supports a table, never replaces one. */
export function TrendChart({ title, unit, labels, series, summary, height = 160 }: Props) {
  const colors = useTheme();
  const width = 320; // the drawing is scaled to the card by viewBox
  const plot: Plot = { ...PLOT, width, height };
  const domain = domainOf(series.flatMap((s) => s.values));
  if (!domain) return null;
  const stroke = { primary: colors.primary, muted: colors.textMuted } as const;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={styles.wrap}>
      <View style={styles.head}>
        <Text variant="label">{title}</Text>
        <Text variant="caption" tone="textMuted">
          {unit}
        </Text>
      </View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {ticks(domain).map((tick) => (
          <G key={tick}>
            <Line
              x1={plot.left}
              x2={width - plot.right}
              y1={yAt(tick, domain, plot)}
              y2={yAt(tick, domain, plot)}
              stroke={colors.border}
              strokeWidth={1}
            />
            <SvgText
              x={plot.left - 6}
              y={yAt(tick, domain, plot) + 4}
              fontSize={10}
              fill={colors.textMuted}
              textAnchor="end"
            >
              {tick}
            </SvgText>
          </G>
        ))}
        {series.map((s) =>
          linePoints(s.values, domain, plot).map((segment) => (
            <G key={`${s.name}-${segment[0].index}`}>
              {segment.length > 1 ? (
                <Polyline
                  points={segment.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="none"
                  stroke={stroke[s.tone]}
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              ) : null}
              {segment.map((p) => (
                <Circle
                  key={p.index}
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  fill={colors.surface}
                  stroke={stroke[s.tone]}
                  strokeWidth={2}
                />
              ))}
            </G>
          )),
        )}
        {labels.length > 0 ? (
          <>
            <SvgText
              x={xAt(0, labels.length, plot)}
              y={height - 6}
              fontSize={10}
              fill={colors.textMuted}
              textAnchor={labels.length > 1 ? "start" : "middle"}
            >
              {labels[0]}
            </SvgText>
            {labels.length > 1 ? (
              <SvgText
                x={xAt(labels.length - 1, labels.length, plot)}
                y={height - 6}
                fontSize={10}
                fill={colors.textMuted}
                textAnchor="end"
              >
                {labels[labels.length - 1]}
              </SvgText>
            ) : null}
          </>
        ) : null}
      </Svg>
      {series.length > 1 ? (
        <View style={styles.legend}>
          {series.map((s) => (
            <View key={s.name} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: stroke[s.tone] }]} />
              <Text variant="caption" tone="textMuted">
                {s.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  legend: { flexDirection: "row", gap: Spacing.lg },
  legendItem: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
  swatch: { width: 10, height: 3, borderRadius: 2 },
});
