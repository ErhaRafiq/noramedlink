import { AlertTriangle } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import type { CycleAverages, CycleWarning } from "@/lib/types";

function value(n: number | null, unit = "days") {
  return n === null ? "Not enough data" : `${n} ${unit}`;
}

/** Averages and regularity, then any advisory warnings (FIGO 2018 wording: talk to a doctor, never a diagnosis). */
export function InsightsCard({ averages, warnings, paused }: { averages: CycleAverages | null; warnings: CycleWarning[]; paused: boolean }) {
  return (
    <Card>
      <CardHeader eyebrow="Your pattern" title="Averages" description="From the cycles you logged in the last 12 months." />
      {averages && averages.cycles_counted + (averages.period_length ? 1 : 0) > 0 ? (
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="Average cycle" text={value(averages.cycle_length)} />
          <Stat label="Average period" text={value(averages.period_length)} />
          <Stat label="Shortest cycle" text={value(averages.shortest_cycle)} />
          <Stat label="Longest cycle" text={value(averages.longest_cycle)} />
          <div>
            <dt className="text-xs font-medium text-ink-muted">Regularity</dt>
            <dd className="mt-1">
              {averages.regularity ? (
                <Badge tone={averages.regularity === "regular" ? "success" : "warning"}>{averages.regularity === "regular" ? "Regular" : "Irregular"}</Badge>
              ) : (
                <span className="text-sm text-ink-muted">Needs 3 or more cycles</span>
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-ink-muted">Averages appear after you log a few periods.</p>
      )}
      {!paused && warnings.length > 0 ? (
        <div className="mt-5 space-y-3" aria-label="Things worth mentioning to a doctor">
          {warnings.map((warning) => (
            <Alert key={warning.code} tone="warning" title={<span className="inline-flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />Worth mentioning to a doctor</span>}>
              {warning.text}
            </Alert>
          ))}
          <p className="text-xs text-ink-muted">These are general guides based on what you logged, not a diagnosis.</p>
        </div>
      ) : null}
    </Card>
  );
}

function Stat({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 text-sm font-semibold text-ink">{text}</dd>
    </div>
  );
}
