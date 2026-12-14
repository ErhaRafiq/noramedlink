"use client";

import { useState } from "react";

import { TrendChart } from "@/components/charts/TrendChart";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useVitalsTrend } from "@/hooks/vitals/use-vitals";
import { WINDOWS, dayLabel } from "@/lib/vitals";
import type { VitalStats, VitalsKind } from "@/lib/types";

const TITLES: Record<VitalsKind, string> = { bp: "Blood pressure trend", sugar: "Blood sugar trend", weight: "Weight trend" };

function num(value: number | null, unit = "") {
  return value === null ? "No data" : `${value}${unit}`;
}

function StatList({ kind, stats }: { kind: VitalsKind; stats: VitalStats }) {
  const unit = kind === "bp" ? " mmHg" : kind === "sugar" ? " mg/dL" : " kg";
  const both = (top: number | null, bottom: number | null) => (top === null ? "No data" : bottom === null ? `${top}${unit}` : `${top}/${bottom}${unit}`);
  const items =
    kind === "bp"
      ? [
          ["Average", both(stats.average, stats.average_diastolic)],
          ["Highest", both(stats.highest, stats.highest_diastolic)],
          ["Lowest", both(stats.lowest, stats.lowest_diastolic)],
        ]
      : [
          ["Average", num(stats.average, unit)],
          ["Highest", num(stats.highest, unit)],
          ["Lowest", num(stats.lowest, unit)],
        ];
  const rangeLabel = kind === "bp" ? "In the normal range" : kind === "sugar" ? "In the usual range" : "In the healthy BMI range";
  return (
    <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(([label, text]) => (
        <div key={label}>
          <dt className="text-xs font-medium text-ink-muted">{label}</dt>
          <dd className="mt-1 text-sm font-semibold text-ink">{text}</dd>
        </div>
      ))}
      <div>
        <dt className="text-xs font-medium text-ink-muted">{rangeLabel}</dt>
        <dd className="mt-1 text-sm font-semibold text-ink">{stats.percent_in_range === null ? "Not available" : `${stats.percent_in_range} % of readings`}</dd>
      </div>
    </dl>
  );
}

/** 7, 30 or 90 days of one tracker: the chart, the averages, the highest and lowest, and the share in range. */
export function TrendCard({ kind, version }: { kind: VitalsKind; version: number }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const { trend, error, loading } = useVitalsTrend(kind, days, version);
  const rows =
    trend?.points.map((p) => ({ label: dayLabel(p.at), systolic: p.systolic, diastolic: p.diastolic, value: p.value })) ?? [];

  return (
    <Card>
      <CardHeader
        eyebrow="Trend"
        title={TITLES[kind]}
        action={
          <div role="group" aria-label="Time range" className="flex gap-1.5">
            {WINDOWS.map((window) => (
              <Button key={window} size="sm" variant={window === days ? "primary" : "secondary"} aria-pressed={window === days} onClick={() => setDays(window)}>
                {window} days
              </Button>
            ))}
          </div>
        }
      />
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : loading || !trend ? (
        <Skeleton className="h-56 w-full" />
      ) : trend.stats.count === 0 ? (
        <p className="text-sm text-ink-muted">No readings in the last {days} days.</p>
      ) : (
        <>
          {rows.length >= 2 ? (
            <TrendChart
              rows={rows}
              series={
                kind === "bp"
                  ? [
                      { key: "systolic", label: "Upper (systolic)", lead: true },
                      { key: "diastolic", label: "Lower (diastolic)" },
                    ]
                  : [{ key: "value", label: kind === "sugar" ? "Sugar (mg/dL)" : "Weight (kg)", lead: true }]
              }
              height={240}
              description={`${TITLES[kind]} over the last ${days} days`}
            />
          ) : (
            <p className="text-sm text-ink-muted">One reading so far. The chart appears with the second.</p>
          )}
          <StatList kind={kind} stats={trend.stats} />
          {trend.paused_note ? <p className="mt-3 text-xs text-ink-muted">{trend.paused_note}</p> : null}
        </>
      )}
    </Card>
  );
}
