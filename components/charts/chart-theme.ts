/** One palette for every chart: the accent leads, everything else sits in neutral steps (unslop: one accent per chart). */
export const CHART = {
  accent: "#2563EB",
  neutral: "#8B94A5",
  neutralSoft: "#C3C9D4",
  grid: "rgba(17, 24, 39, 0.08)",
  label: "#5B6475",
} as const;

export const AXIS_PROPS = {
  tick: { fill: CHART.label, fontSize: 12, fontFamily: "var(--font-mono)" },
  axisLine: false,
  tickLine: false,
} as const;

export const TOOLTIP_STYLE = {
  contentStyle: {
    borderRadius: 10,
    border: "1px solid #E4E8EE",
    boxShadow: "0 8px 24px rgba(15, 23, 42, 0.06)",
    fontSize: 13,
    padding: "8px 12px",
  },
  labelStyle: { color: CHART.label, marginBottom: 4 },
  cursor: { stroke: CHART.grid },
} as const;
