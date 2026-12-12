"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { api } from "@/lib/api";
import { prettyDate } from "@/lib/cycle";
import type { CycleDoctorSummary } from "@/lib/types";

/**
 * A short cycle summary, only while the patient has switched sharing on. Nothing is shown (no card at all) when it
 * is off, the patient is not a female patient, or the request fails: a doctor never sees daily logs, symptoms,
 * moods or notes. Each time the summary is loaded it is recorded in the patient's access history.
 */
export function CycleSummaryCard({ patientId, patientName }: { patientId: number; patientName: string }) {
  const [summary, setSummary] = useState<CycleDoctorSummary | null>(null);

  useEffect(() => {
    let current = true;
    api
      .patientCycleSummary(patientId)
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

  if (!summary?.shared) return null;
  const stats = summary.averages;
  return (
    <Card id="cycle-summary">
      <CardHeader
        eyebrow="Cycle summary"
        title={`Cycle tracking: ${patientName}`}
        description="Shared by the patient. A summary only: no daily logs, symptoms, mood or notes."
      />
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Item label="Last period began">{summary.last_period_start ? prettyDate(summary.last_period_start) : "Not logged"}</Item>
        <Item label="Average cycle">{stats?.cycle_length != null ? `${stats.cycle_length} days` : "Not enough data"}</Item>
        <Item label="Average period">{stats?.period_length != null ? `${stats.period_length} days` : "Not enough data"}</Item>
        <Item label="Shortest to longest cycle">{stats?.shortest_cycle != null ? `${stats.shortest_cycle} to ${stats.longest_cycle} days` : "Not enough data"}</Item>
        <Item label="Regularity">
          {stats?.regularity ? <Badge tone={stats.regularity === "regular" ? "success" : "warning"}>{stats.regularity === "regular" ? "Regular" : "Irregular"}</Badge> : "Needs 3 or more cycles"}
        </Item>
      </dl>
      {summary.paused ? <Alert tone="info" className="mt-4">{summary.note}</Alert> : null}
      {summary.warnings.length > 0 ? (
        <div className="mt-4 space-y-2">
          {summary.warnings.map((warning) => (
            <Alert key={warning.code} tone="warning">
              {warning.text}
            </Alert>
          ))}
        </div>
      ) : null}
      <p className="mt-4 text-xs text-ink-muted">Based on what the patient logged. Advisory only, for physician review. Not a diagnosis.</p>
    </Card>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}
