/** One palette for every chart: the accent leads, everything else sits in neutral steps (unslop: one accent per chart). */
export const CHART = {
  accent: "#4F46E5",
  neutral: "#9AA7A6",
  neutralSoft: "#C9D4D3",
  grid: "rgba(15, 31, 30, 0.08)",
  label: "#5B6B6A",
} as const;

export const AXIS_PROPS = {
  tick: { fill: CHART.label, fontSize: 12, fontFamily: "var(--font-mono)" },
  axisLine: false,
  tickLine: false,
} as const;

export const TOOLTIP_STYLE = {
  contentStyle: {
    borderRadius: 10,
    border: "1px solid #E5ECEB",
    background: "#FFFFFF",
    color: "#0F1F1E",
    boxShadow: "0 8px 24px rgba(15, 40, 38, 0.1)",
    fontSize: 13,
    padding: "8px 12px",
  },
  labelStyle: { color: CHART.label, marginBottom: 4 },
  cursor: { stroke: CHART.grid },
} as const;
