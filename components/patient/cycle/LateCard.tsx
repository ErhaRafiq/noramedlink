"use client";

import { useState } from "react";
import { Stethoscope } from "lucide-react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { isoDate, prettyDate } from "@/lib/cycle";
import type { CycleOverview } from "@/lib/types";

/** Shown when the period is a week or more late. Four honest choices; nothing here says she is or is not pregnant. */
export function LateCard({
  overview,
  busy,
  wording,
  onLogNow,
  onChoice,
  onAddPast,
}: {
  overview: CycleOverview;
  busy: string | null;
  wording: (text: string) => string;
  onLogNow: () => Promise<ActionResult>;
  onChoice: (choice: "missed" | "forgot" | "pregnant_possible") => Promise<ActionResult>;
  onAddPast: (date: string) => Promise<ActionResult>;
}) {
  const [step, setStep] = useState<"ask" | "forgot" | "test">("ask");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const days = overview.today?.days ?? 0;

  async function run(request: () => Promise<ActionResult>, next?: typeof step) {
    setError("");
    const result = await request();
    if (!result.ok) setError(result.message);
    else if (next) setStep(next);
    return result;
  }

  return (
    <div className="cy-card" role="group" aria-label={wording("Late period")}>
      <h2 className="text-base font-extrabold">{wording(`Your period is ${days} days late`)}</h2>
      <p className="mt-1 text-sm font-semibold text-ink-muted">Cycles do vary. Tell us what happened so your estimates stay honest.</p>
      {step === "ask" ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" className="cy-btn-soft" disabled={busy !== null} onClick={() => void run(onLogNow)}>
            Log it now
          </button>
          <button type="button" className="cy-btn-soft" disabled={busy !== null} onClick={() => void run(() => onChoice("forgot"), "forgot")}>
            I forgot to log
          </button>
          <button type="button" className="cy-btn-soft" disabled={busy !== null} onClick={() => void run(() => onChoice("pregnant_possible"), "test")}>
            Take a test
          </button>
          <Link href="/doctors" className="cy-btn-soft">
            <Stethoscope className="h-4 w-4" aria-hidden /> Talk to a doctor
          </Link>
        </div>
      ) : null}
      {step === "forgot" ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-semibold">When did it start? That gap will not be counted as a cycle.</p>
          <input type="date" aria-label="First day of the period you forgot to log" max={isoDate(new Date())} value={date} onChange={(e) => setDate(e.target.value)} className="form-field" />
          <div className="flex gap-2">
            <button type="button" className="cy-btn" disabled={!date || busy !== null} onClick={() => void run(() => onAddPast(date))}>
              {busy === "period" ? "Saving..." : "Save"}
            </button>
            <button type="button" className="cy-btn-soft" onClick={() => setStep("ask")}>Back</button>
          </div>
        </div>
      ) : null}
      {step === "test" ? (
        <p className="mt-4 text-sm font-semibold leading-6">
          A home pregnancy test is the quickest way to find out. If it is positive, or {wording("your period")} stays away, talk to a doctor. Your answer is saved
          and nothing is assumed.
          <button type="button" className="cy-btn-soft mt-3" onClick={() => setStep("ask")}>Back</button>
        </p>
      ) : null}
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
      {overview.last_period_start ? <p className="mt-3 text-xs font-semibold text-ink-muted">Last {wording("period")} began {prettyDate(overview.last_period_start)}.</p> : null}
    </div>
  );
}
