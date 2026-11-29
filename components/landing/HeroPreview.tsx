import { TrendChart } from "@/components/charts/TrendChart";

// An example of what the app shows after a patient uploads a blood test and logs a few readings.
const READINGS = [
  { label: "12 Sep", systolic: 128, diastolic: 84 },
  { label: "19 Sep", systolic: 126, diastolic: 82 },
  { label: "26 Sep", systolic: 131, diastolic: 85 },
  { label: "3 Oct", systolic: 124, diastolic: 80 },
  { label: "10 Oct", systolic: 122, diastolic: 79 },
  { label: "17 Oct", systolic: 121, diastolic: 78 },
];

const RESULTS = [
  { name: "Hemoglobin", value: "12.8 g/dL", note: "In the usual range" },
  { name: "Fasting sugar", value: "118 mg/dL", note: "A little above the usual range", flagged: true },
  { name: "Creatinine", value: "0.9 mg/dL", note: "In the usual range" },
];

/** What the product produces, drawn in code: a report summary and a blood pressure trend. */
export function HeroPreview() {
  return (
    <div className="w-full rounded-[16px] border border-line bg-white p-2 shadow-calm" aria-label="Example of a report summary and a blood pressure trend">
      <div className="rounded-[10px] border border-line bg-surface-page p-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium text-ink">Blood test, 7 Sep</p>
          <p className="font-mono text-xs text-ink-muted">3 results</p>
        </div>
        <ul className="mt-3 divide-y divide-line">
          {RESULTS.map((r) => (
            <li key={r.name} className="flex items-center justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <p className="text-sm text-ink">{r.name}</p>
                <p className={`text-xs ${r.flagged ? "text-amber-700" : "text-ink-muted"}`}>{r.note}</p>
              </div>
              <p className="flex-shrink-0 font-mono text-sm tabular-nums text-ink">{r.value}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm leading-6 text-ink-muted">
          Your sugar is slightly high after fasting. Mention it to your doctor at your next visit.
        </p>
      </div>

      <div className="px-4 pb-3 pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium text-ink">Blood pressure</p>
          <p className="text-xs text-ink-muted">Last 6 weeks, mmHg</p>
        </div>
        <div className="mt-3">
          <TrendChart
            rows={READINGS}
            series={[
              { key: "systolic", label: "Upper", lead: true },
              { key: "diastolic", label: "Lower" },
            ]}
            height={200}
            description="Example blood pressure readings over six weeks"
          />
        </div>
      </div>
    </div>
  );
}
