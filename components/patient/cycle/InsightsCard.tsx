"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Alert } from "@/components/ui/alert";
import { ErrorState } from "@/components/ui/spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { PHASE_LABEL } from "@/lib/cycle";
import type { CycleAverages, CycleInsights, CycleWarning } from "@/lib/types";

const SYMPTOM_NAME: Record<string, string> = { breast_tenderness: "Breast tenderness", back_pain: "Back pain", insomnia: "Trouble sleeping" };
const nice = (value: string) => SYMPTOM_NAME[value] ?? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

/** Averages, how your cycle length varies, common symptoms by phase, a tip for each phase and any warnings. */
export function InsightsCard({ averages, warnings, paused, version }: { averages: CycleAverages | null; warnings: CycleWarning[]; paused: boolean; version: number }) {
  const [data, setData] = useState<CycleInsights | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .cycleInsights()
      .then((d) => current && (setData(d), setError("")))
      .catch((err: unknown) => current && setError(err instanceof Error ? err.message : "Insights could not be loaded."));
    return () => {
      current = false;
    };
  }, [version, attempt]);

  return (
    <div className="space-y-4">
      {paused ? <Alert tone="info">Predictions and warnings are paused while your profile says you are pregnant.</Alert> : null}
      {warnings.map((w) => (
        <Alert key={w.code} tone="warning">{w.text}</Alert>
      ))}
      <section className="cy-card" aria-label="Averages">
        <h2 className="text-base font-extrabold">Your averages</h2>
        {averages && averages.cycles_counted > 0 ? (
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Cycle length" value={averages.cycle_length != null ? `${averages.cycle_length} days` : "–"} />
            <Stat label="Period length" value={averages.period_length != null ? `${averages.period_length} days` : "–"} />
            <Stat label="Shortest to longest" value={averages.shortest_cycle != null ? `${averages.shortest_cycle} to ${averages.longest_cycle}` : "–"} />
            <Stat label="Regularity" value={averages.regularity ? (averages.regularity === "regular" ? "Regular" : "Varies") : "–"} />
          </dl>
        ) : (
          <p className="mt-2 text-sm font-semibold text-ink-muted">Log two periods in a row to see averages. Nothing is shown until then.</p>
        )}
      </section>
      {error ? (
        <ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !data ? (
        <Skeleton className="h-56 w-full" />
      ) : (
        <>
          <section className="cy-card" aria-label="Cycle length over time">
            <h2 className="text-base font-extrabold">How your cycle length varies</h2>
            {data.cycle_lengths.length === 0 ? (
              <p className="mt-2 text-sm font-semibold text-ink-muted">No full cycle yet. The chart appears after your second logged period.</p>
            ) : (
              <>
                <div className="mt-3 h-52 w-full" role="img" aria-label={`Bar chart of your last ${data.cycle_lengths.length} cycle lengths in days`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.cycle_lengths.map((c) => ({ ...c, name: c.start.slice(5) }))} margin={{ left: -18, right: 4, top: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--cy-card-border)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--cy-muted)" }} />
                      <YAxis tick={{ fontSize: 11, fill: "var(--cy-muted)" }} domain={[0, "dataMax + 5"]} />
                      <Tooltip formatter={(v) => [`${v} days`, "Cycle"]} />
                      {averages?.cycle_length ? <ReferenceLine y={averages.cycle_length} stroke="var(--cy-lavender)" strokeDasharray="4 4" /> : null}
                      <Bar dataKey="length" radius={[8, 8, 0, 0]}>
                        {data.cycle_lengths.map((c) => (
                          <Cell key={c.start} fill={c.counted ? "var(--cy-rose)" : "var(--cy-peach)"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-2 text-xs font-semibold text-ink-muted">Rose bars are counted in your average. Peach bars are left out (a missed log or an unusual gap). The dashed line is your average.</p>
              </>
            )}
          </section>
          <section className="cy-card" aria-label="Common symptoms by phase">
            <h2 className="text-base font-extrabold">Common symptoms by phase</h2>
            {Object.keys(data.symptoms_by_phase).length === 0 ? (
              <p className="mt-2 text-sm font-semibold text-ink-muted">Log symptoms on a few days and the pattern shows here.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {Object.entries(data.symptoms_by_phase).map(([phase, items]) => (
                  <li key={phase}>
                    <p className="text-sm font-extrabold">{PHASE_LABEL[phase] ?? phase}</p>
                    <p className="mt-1 flex flex-wrap gap-1.5">
                      {items.map((item) => (
                        <span key={item.symptom} className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: "var(--cy-blush)" }}>
                          {nice(item.symptom)} · {item.days} {item.days === 1 ? "day" : "days"}
                        </span>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="cy-card" aria-label="Tips for each phase">
            <h2 className="text-base font-extrabold">Gentle tips by phase</h2>
            <ul className="mt-3 space-y-2">
              {Object.entries(data.tips).map(([phase, tip]) => (
                <li key={phase} className="text-sm font-semibold leading-6" style={data.current_phase === phase ? { background: "var(--cy-blush)", borderRadius: 16, padding: "8px 12px" } : { padding: "0 12px" }}>
                  <span className="font-extrabold">{PHASE_LABEL[phase] ?? phase}: </span>
                  {tip}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <p className="px-1 text-xs font-semibold leading-5 text-ink-muted">
        Estimates only, based on what you log. Not medical advice, not a way to prevent or plan a pregnancy. For physician review if something worries you.
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-2xl p-3" style={{ background: "var(--cy-blush)" }}>
      <dt className="text-xs font-bold text-ink-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-base font-extrabold">{value}</dd>
    </div>
  );
}
