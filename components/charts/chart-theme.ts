/** One palette for every chart: the accent leads, everything else sits in neutral steps (unslop: one accent per chart). */
export const CHART = {
  accent: "#C42F7A",
  neutral: "#B79BB3",
  neutralSoft: "#E6D3E2",
  grid: "rgba(120, 40, 90, 0.1)",
  label: "#7D5F79",
} as const;

export const AXIS_PROPS = {
  tick: { fill: CHART.label, fontSize: 12, fontFamily: "var(--font-mono)" },
  axisLine: false,
  tickLine: false,
} as const;

export const TOOLTIP_STYLE = {
  contentStyle: {
    borderRadius: 10,
    border: "1px solid #F3DDE6",
    background: "#FFFFFF",
    color: "#3B1F3A",
    boxShadow: "0 8px 24px rgba(120, 40, 90, 0.14)",
    fontSize: 13,
    padding: "8px 12px",
  },
  labelStyle: { color: CHART.label, marginBottom: 4 },
  cursor: { stroke: CHART.grid },
} as const;
