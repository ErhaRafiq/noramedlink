"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AXIS_PROPS, CHART, TOOLTIP_STYLE } from "./chart-theme";

export type TrendSeries = { key: string; label: string; /** The one series that matters gets the accent. */ lead?: boolean };

/**
 * A line chart over time. Rows are `{ label, <series key>: number }`. The lead series takes the accent, the
 * rest sit in neutral grey. The data is also available as text for screen readers.
 */
export function TrendChart({
  rows,
  series,
  height = 300,
  unit,
  description,
}: {
  rows: Array<Record<string, number | string | null>>;
  series: TrendSeries[];
  height?: number;
  unit?: string;
  description: string;
}) {
  return (
    <figure className="m-0">
      <div style={{ height }} role="img" aria-label={description}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="label" {...AXIS_PROPS} minTickGap={24} padding={{ left: 8, right: 20 }} />
            <YAxis {...AXIS_PROPS} width={44} domain={["auto", "auto"]} unit={unit} />
            <Tooltip {...TOOLTIP_STYLE} />
            {series.length > 1 ? <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: CHART.label }} /> : null}
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                type="monotone"
                stroke={s.lead ? CHART.accent : CHART.neutral}
                strokeWidth={s.lead ? 2 : 1.5}
                dot={rows.length <= 14 ? { r: 2.5 } : false}
                activeDot={{ r: 4 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">{description}</figcaption>
    </figure>
  );
}
