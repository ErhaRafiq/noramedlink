"use client";

import { useState } from "react";
import { CalendarCheck, Droplets, PencilLine } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { prettyDate } from "@/lib/cycle";
import type { CycleOverview } from "@/lib/types";
import { CycleRing, RingLegend } from "./CycleRing";
import { LateCard } from "./LateCard";
import { WeekStrip } from "./WeekStrip";

/** The home screen: at most three cards (the ring, the week and, only when it applies, the late-period card). */
export function CycleHome({
  overview,
  busy,
  version,
  discreet,
  onStart,
  onEnd,
  onLog,
  onLateChoice,
  onAddPast,
}: {
  overview: CycleOverview;
  busy: string | null;
  version: number;
  discreet: boolean;
  onStart: () => Promise<ActionResult>;
  onEnd: () => Promise<ActionResult>;
  onLog: (day: string) => void;
  onLateChoice: (choice: "missed" | "forgot" | "pregnant_possible") => Promise<ActionResult>;
  onAddPast: (date: string) => Promise<ActionResult>;
}) {
  const [error, setError] = useState("");
  const wording = (text: string) => (discreet ? text.replace(/period/g, "cycle").replace(/Period/g, "Cycle") : text);
  const { prediction, current_period: current } = overview;
  const ongoing = Boolean(current?.ongoing);

  async function act(request: () => Promise<ActionResult>) {
    setError("");
    const result = await request();
    if (!result.ok) setError(result.message);
  }

  return (
    <div className="space-y-4">
      <section className="cy-card text-center" aria-label="Today">
        <CycleRing overview={overview} wording={wording} />
        {!overview.paused && overview.last_period_start ? <RingLegend /> : null}
        {error ? <Alert tone="error" className="mt-3 text-left">{error}</Alert> : null}
        {overview.paused ? <Alert tone="info" className="mt-3 text-left">{overview.note}</Alert> : null}
        <div className="mt-5 flex flex-col items-center gap-3">
          {ongoing ? (
            <button type="button" className="cy-btn w-full max-w-xs !min-h-[56px] text-base" disabled={busy !== null} onClick={() => void act(onEnd)}>
              <CalendarCheck className="h-5 w-5" aria-hidden /> {busy === "end" ? "Saving..." : wording("Period ended?")}
            </button>
          ) : (
            <button type="button" className="cy-btn w-full max-w-xs !min-h-[56px] text-base" disabled={busy !== null} onClick={() => void act(onStart)}>
              <Droplets className="h-5 w-5" aria-hidden /> {busy === "start" ? "Saving..." : wording("Log period")}
            </button>
          )}
          <button type="button" className="cy-btn-soft" onClick={() => onLog(new Date().toLocaleDateString("sv-SE"))}>
            <PencilLine className="h-4 w-4" aria-hidden /> Log how you feel today
          </button>
        </div>
        {prediction && !overview.paused ? (
          <dl className="mt-5 grid gap-3 text-left sm:grid-cols-2">
            <Fact label={wording("Next period")}>
              {prettyDate(prediction.next_period)}
              <span className="block text-xs font-semibold text-ink-muted">Likely {prettyDate(prediction.range_start)} to {prettyDate(prediction.range_end)}</span>
            </Fact>
            <Fact label="Fertile window (estimate)">
              {prettyDate(prediction.fertile_start)} to {prettyDate(prediction.fertile_end)}
              <span className="block text-xs font-semibold text-ink-muted">Estimated ovulation {prettyDate(prediction.ovulation)}</span>
            </Fact>
            <p className="text-xs font-semibold text-ink-muted sm:col-span-2">{prediction.confidence_reason}</p>
          </dl>
        ) : !overview.paused ? (
          <p className="mt-4 text-sm font-semibold text-ink-muted">{wording("No periods logged yet. Tap Log period when your next one starts, or add a past one under More.")}</p>
        ) : null}
        <p className="mt-4 text-xs font-semibold leading-5 text-ink-muted">{overview.note} Predictions are estimates and cannot be used to prevent or plan a pregnancy.</p>
      </section>
      <WeekStrip version={version} onPick={onLog} />
      {overview.today?.late_needs_answer && !overview.paused ? (
        <LateCard overview={overview} busy={busy} wording={wording} onLogNow={onStart} onChoice={onLateChoice} onAddPast={onAddPast} />
      ) : null}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl p-3" style={{ background: "var(--cy-blush)" }}>
      <dt className="text-xs font-bold text-ink-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm font-extrabold">{children}</dd>
    </div>
  );
}
