/** One palette for every chart: the accent leads, everything else sits in neutral steps (unslop: one accent per chart). */
export const CHART = {
  accent: "#83BCEB",
  neutral: "#A9A5D6",
  neutralSoft: "#4A6288",
  grid: "rgba(168, 200, 235, 0.14)",
  label: "#B4C0D6",
} as const;

export const AXIS_PROPS = {
  tick: { fill: CHART.label, fontSize: 12, fontFamily: "var(--font-mono)" },
  axisLine: false,
  tickLine: false,
} as const;

export const TOOLTIP_STYLE = {
  contentStyle: {
    borderRadius: 10,
    border: "1px solid rgba(168, 200, 235, 0.25)",
    background: "#1B2C4D",
    color: "#F2F5FA",
    boxShadow: "0 8px 24px rgba(4, 10, 24, 0.45)",
    fontSize: 13,
    padding: "8px 12px",
  },
  labelStyle: { color: CHART.label, marginBottom: 4 },
  cursor: { stroke: CHART.grid },
} as const;
