"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AXIS_PROPS, CHART, TOOLTIP_STYLE } from "./chart-theme";

/** A comparison across a few categories, as bars. The tallest bar takes the accent. */
export function CategoryBars({
  rows,
  height = 260,
  description,
}: {
  rows: Array<{ label: string; value: number }>;
  height?: number;
  description: string;
}) {
  const top = Math.max(...rows.map((r) => r.value), 0);
  return (
    <div style={{ height }} role="img" aria-label={description}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="label" {...AXIS_PROPS} />
          <YAxis {...AXIS_PROPS} allowDecimals={false} width={40} />
          <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: "rgba(17,24,39,0.04)" }} />
          <Bar dataKey="value" name="Appointments" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
            {rows.map((r) => (
              <Cell key={r.label} fill={r.value === top && top > 0 ? CHART.accent : CHART.neutralSoft} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
