"use client";

import { useState } from "react";
import { CalendarCheck, CalendarX, Droplets } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { CONFIDENCE_LABEL, PHASE_LABEL, prettyDate } from "@/lib/cycle";
import type { CycleOverview } from "@/lib/types";

/** The big card: today's headline, the cycle day and phase, the next prediction, and the two buttons. */
export function TodayCard({
  overview,
  busy,
  onStart,
  onEnd,
}: {
  overview: CycleOverview;
  busy: string | null;
  onStart: () => Promise<ActionResult>;
  onEnd: () => Promise<ActionResult>;
}) {
  const [error, setError] = useState("");
  const { today, prediction, current_period: current } = overview;

  async function act(request: () => Promise<ActionResult>) {
    setError("");
    const result = await request();
    if (!result.ok) setError(result.message);
  }

  return (
    <Card>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="section-eyebrow">Today</p>
          {overview.paused ? (
            <h2 className="mt-1.5 text-2xl font-semibold text-ink">Predictions paused</h2>
          ) : (
            <h2 className="mt-1.5 text-2xl font-semibold text-ink sm:text-3xl">{today?.headline ?? "Log your last period"}</h2>
          )}
          {!overview.paused && today?.cycle_day ? (
            <p className="mt-1 text-sm text-ink-muted">
              Cycle day {today.cycle_day}
              {today.phase ? ` · ${PHASE_LABEL[today.phase] ?? today.phase}` : ""}
            </p>
          ) : null}
        </div>
        <div className="flex flex-shrink-0 flex-col gap-2 sm:items-end">
          <Button onClick={() => void act(onStart)} loading={busy === "start"} disabled={busy !== null || Boolean(current)} icon={<Droplets className="h-4 w-4" />}>
            {busy === "start" ? "Saving..." : "My period started today"}
          </Button>
          <Button variant="secondary" onClick={() => void act(onEnd)} loading={busy === "end"} disabled={busy !== null || !current?.ongoing} icon={<CalendarCheck className="h-4 w-4" />}>
            {busy === "end" ? "Saving..." : "My period ended today"}
          </Button>
        </div>
      </div>

      {error ? <Alert tone="error" className="mt-4">{error}</Alert> : null}
      {overview.paused ? <Alert tone="info" className="mt-4">{overview.note}</Alert> : null}

      {prediction && !overview.paused ? (
        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
          <Fact label="Next period">
            {prettyDate(prediction.next_period)}
            <span className="block text-xs font-normal text-ink-muted">
              Likely {prettyDate(prediction.range_start)} to {prettyDate(prediction.range_end)}
            </span>
          </Fact>
          <Fact label="Fertile window (estimate)">
            {prettyDate(prediction.fertile_start)} to {prettyDate(prediction.fertile_end)}
            <span className="block text-xs font-normal text-ink-muted">Estimated ovulation {prettyDate(prediction.ovulation)}</span>
          </Fact>
          <Fact label="Confidence">
            <Badge tone={prediction.confidence === "high" ? "success" : prediction.confidence === "medium" ? "info" : "warning"}>
              {CONFIDENCE_LABEL[prediction.confidence]}
            </Badge>
            <span className="mt-1 block text-xs font-normal text-ink-muted">
              {prediction.based_on_cycles > 0 ? `From your last ${prediction.based_on_cycles} logged cycle${prediction.based_on_cycles === 1 ? "" : "s"}` : "From your usual cycle length"}
            </span>
          </Fact>
        </dl>
      ) : null}
      {!prediction && !overview.paused ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-ink-muted">
          <CalendarX className="h-4 w-4" aria-hidden /> No period logged yet. Tap &ldquo;My period started today&rdquo; or add a past period below.
        </p>
      ) : null}
      <p className="mt-5 text-xs leading-5 text-ink-muted">{overview.note} Predictions are estimates and cannot be used to prevent or plan a pregnancy.</p>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}
