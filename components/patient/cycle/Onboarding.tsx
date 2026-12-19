"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, HeartPulse } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { GOALS, isoDate } from "@/lib/cycle";
import type { CycleGoal, CycleSettingsInput } from "@/lib/types";

/** Three cards you can swipe or step through: the last period, the usual cycle length (or "Not sure"), and a goal. */
export function Onboarding({ busy, onSave }: { busy: boolean; onSave: (input: CycleSettingsInput) => Promise<ActionResult> }) {
  const [step, setStep] = useState(0);
  const [last, setLast] = useState("");
  const [cycle, setCycle] = useState("28");
  const [unsure, setUnsure] = useState(false);
  const [period, setPeriod] = useState("5");
  const [goal, setGoal] = useState<CycleGoal>("track");
  const [error, setError] = useState("");
  const track = useRef<HTMLDivElement>(null);
  const today = isoDate(new Date());

  function go(next: number) {
    setStep(next);
    const el = track.current;
    if (el) el.scrollTo({ left: el.clientWidth * next, behavior: "auto" });
  }

  function onScroll() {
    const el = track.current;
    if (el && el.clientWidth) setStep(Math.round(el.scrollLeft / el.clientWidth));
  }

  async function finish() {
    const cycleLength = unsure ? 28 : Number(cycle);
    const periodLength = Number(period);
    if (!Number.isInteger(cycleLength) || cycleLength < 15 || cycleLength > 90) return setError("Usual cycle length must be between 15 and 90 days.");
    if (!Number.isInteger(periodLength) || periodLength < 1 || periodLength > 15) return setError("Usual period length must be between 1 and 15 days.");
    setError("");
    const result = await onSave({ usual_cycle_length: cycleLength, usual_period_length: periodLength, goal, ...(last ? { last_period_start: last } : {}) });
    if (!result.ok) setError(result.message);
  }

  return (
    <div className="cy-card !p-0 overflow-hidden">
      <div className="px-5 pt-5">
        <p className="text-xs font-extrabold uppercase tracking-wide text-ink-muted">Step {step + 1} of 3</p>
        <h2 className="mt-1 text-2xl font-extrabold">Set up cycle tracking</h2>
        <p className="mt-1 text-sm font-semibold text-ink-muted">Private and optional. Nothing is shared with a doctor unless you switch that on later.</p>
      </div>
      <div ref={track} onScroll={onScroll} className="mt-4 flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <section aria-label="Last period" className="w-full flex-shrink-0 snap-center space-y-3 px-5 pb-2">
          <h3 className="text-lg font-extrabold">When did your last period start?</h3>
          <label className="block">
            <span className="text-sm font-bold">First day of your last period (optional)</span>
            <input type="date" max={today} value={last} onChange={(e) => setLast(e.target.value)} className="form-field mt-2" />
          </label>
          <p className="text-xs font-semibold text-ink-muted">Not sure? Leave it empty and log it when your next period starts. Nothing is guessed.</p>
        </section>
        <section aria-label="Cycle length" className="w-full flex-shrink-0 snap-center space-y-3 px-5 pb-2">
          <h3 className="text-lg font-extrabold">How long is your usual cycle?</h3>
          <label className="block">
            <span className="text-sm font-bold">Usual cycle length (days)</span>
            <input type="number" inputMode="numeric" min={15} max={90} disabled={unsure} value={cycle} onChange={(e) => setCycle(e.target.value)} className="form-field mt-2" />
          </label>
          <button type="button" className="cy-chip" aria-pressed={unsure} onClick={() => setUnsure((v) => !v)}>
            Not sure
          </button>
          {unsure ? <p className="text-xs font-semibold text-ink-muted">We will start from 28 days and use your own logged cycles as soon as you have some.</p> : null}
          <label className="block">
            <span className="text-sm font-bold">Usual period length (days)</span>
            <input type="number" inputMode="numeric" min={1} max={15} value={period} onChange={(e) => setPeriod(e.target.value)} className="form-field mt-2" />
          </label>
        </section>
        <section aria-label="Goal" className="w-full flex-shrink-0 snap-center space-y-3 px-5 pb-2">
          <h3 className="text-lg font-extrabold">What would you like from this?</h3>
          <div className="space-y-2" role="radiogroup" aria-label="Goal">
            {GOALS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={goal === option.value}
                onClick={() => setGoal(option.value)}
                className="w-full rounded-2xl border-2 px-4 py-3 text-left"
                style={{ borderColor: goal === option.value ? "var(--cy-rose)" : "var(--cy-card-border)", background: goal === option.value ? "var(--cy-blush)" : "transparent" }}
              >
                <span className="block text-sm font-extrabold">{option.label}</span>
                <span className="block text-xs font-semibold text-ink-muted">{option.hint}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
      {error ? <Alert tone="error" className="mx-5 mt-3">{error}</Alert> : null}
      <div className="flex items-center justify-between gap-3 p-5">
        <button type="button" className="cy-btn-soft" onClick={() => go(step - 1)} disabled={step === 0 || busy} aria-label="Back">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Back
        </button>
        <div className="flex gap-1.5" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2 w-2 rounded-full" style={{ background: i === step ? "var(--cy-rose)" : "var(--cy-blush)" }} />
          ))}
        </div>
        {step < 2 ? (
          <button type="button" className="cy-btn" onClick={() => go(step + 1)}>
            Next <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <button type="button" className="cy-btn" disabled={busy} onClick={() => void finish()}>
            <HeartPulse className="h-4 w-4" aria-hidden /> {busy ? "Saving..." : "Start tracking"}
          </button>
        )}
      </div>
    </div>
  );
}
