"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { api } from "@/lib/api";
import { describeReading, toneOf, whenText } from "@/lib/vitals";
import type { VitalsDoctorSummary, VitalsDoctorTracker } from "@/lib/types";

function Row({ label, tracker, unit, diastolic }: { label: string; tracker: VitalsDoctorTracker; unit: string; diastolic: boolean }) {
  const { last, stats } = tracker;
  const average = stats.average === null ? "No data" : diastolic ? `${stats.average}/${stats.average_diastolic} ${unit}` : `${stats.average} ${unit}`;
  return (
    <div className="rounded-control border border-line p-4">
      <h3 className="text-sm font-semibold text-ink">{label}</h3>
      {last ? (
        <p className="mt-1 text-sm text-ink">
          Latest <strong>{describeReading(last)}</strong>
          {last.context_label ? ` (${last.context_label.toLowerCase()})` : ""}, {whenText(last.measured_at)}{" "}
          {last.category ? <Badge tone={toneOf(last.category)}>{last.category.label}</Badge> : null}
        </p>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">No readings.</p>
      )}
      <p className="mt-1 text-xs text-ink-muted">
        Last 30 days: {stats.count} reading{stats.count === 1 ? "" : "s"}, average {average}
        {stats.percent_in_range === null ? "" : `, ${stats.percent_in_range} % in range`}.
      </p>
      {tracker.warnings.length > 0 ? (
        <div className="mt-3 space-y-2">
          {tracker.warnings.map((warning) => (
            <Alert key={warning.code} tone={warning.level === "urgent" ? "error" : "warning"}>
              {warning.text}
            </Alert>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A short blood pressure and sugar summary, only while the patient lets doctors see it. When she has turned it off,
 * or the request fails, no card is shown at all. A doctor never sees notes. Each load is recorded in her access history.
 */
export function VitalsSummaryCard({ patientId, patientName }: { patientId: number; patientName: string }) {
  const [summary, setSummary] = useState<VitalsDoctorSummary | null>(null);

  useEffect(() => {
    let current = true;
    api
      .patientVitalsSummary(patientId)
      .then((data) => {
        if (current) setSummary(data);
      })
      .catch(() => {
        if (current) setSummary(null);
      });
    return () => {
      current = false;
    };
  }, [patientId]);

  if (!summary?.shared || !summary.bp || !summary.sugar) return null;
  return (
    <Card id="vitals-summary">
      <CardHeader eyebrow="Health tracker" title={`Blood pressure and sugar: ${patientName}`} description="Shared by the patient. Numbers and ranges only, no notes." />
      {summary.paused_note ? <Alert tone="info" className="mb-4">{summary.paused_note}</Alert> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Row label="Blood pressure" tracker={summary.bp} unit="mmHg" diastolic />
        <Row label="Blood sugar" tracker={summary.sugar} unit="mg/dL" diastolic={false} />
      </div>
      {summary.note ? <p className="mt-4 text-xs text-ink-muted">{summary.note}</p> : null}
    </Card>
  );
}
