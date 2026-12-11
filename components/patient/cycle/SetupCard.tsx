"use client";

import { useState, type FormEvent } from "react";
import { HeartPulse } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { isoDate } from "@/lib/cycle";
import type { CycleSettings, CycleSettingsInput } from "@/lib/types";

/** Opt in (first time) or change the usual lengths. Everything is optional except the two lengths. */
export function SetupCard({
  initial,
  busy,
  onSave,
  onDone,
}: {
  initial: CycleSettings | null;
  busy: boolean;
  onSave: (input: CycleSettingsInput) => Promise<ActionResult>;
  onDone?: () => void;
}) {
  const [cycle, setCycle] = useState(String(initial?.usual_cycle_length ?? 28));
  const [period, setPeriod] = useState(String(initial?.usual_period_length ?? 5));
  const [last, setLast] = useState("");
  const [error, setError] = useState("");
  const today = isoDate(new Date());

  async function submit(event: FormEvent) {
    event.preventDefault();
    const cycleLength = Number(cycle);
    const periodLength = Number(period);
    if (!Number.isInteger(cycleLength) || cycleLength < 15 || cycleLength > 90) return setError("Usual cycle length must be between 15 and 90 days.");
    if (!Number.isInteger(periodLength) || periodLength < 1 || periodLength > 15) return setError("Usual period length must be between 1 and 15 days.");
    setError("");
    const result = await onSave({
      usual_cycle_length: cycleLength,
      usual_period_length: periodLength,
      ...(last && !initial ? { last_period_start: last } : {}),
    });
    if (!result.ok) setError(result.message);
    else onDone?.();
  }

  return (
    <Card>
      <CardHeader
        eyebrow="Cycle tracking"
        title={initial ? "Your usual cycle" : "Set up cycle tracking"}
        description={
          initial
            ? "Predictions use your logged cycles. These numbers are used until you have logged a few."
            : "Optional and private. Only you can see it. Nothing is shared with a doctor unless you switch that on later."
        }
      />
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <TextField
          label="Usual cycle length (days)"
          hint="First day of one period to the first day of the next. 15 to 90."
          type="number"
          inputMode="numeric"
          min={15}
          max={90}
          value={cycle}
          onChange={(e) => setCycle(e.target.value)}
        />
        <TextField
          label="Usual period length (days)"
          hint="How many days your bleeding usually lasts. 1 to 15."
          type="number"
          inputMode="numeric"
          min={1}
          max={15}
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        />
        {!initial ? (
          <TextField
            wrapperClassName="sm:col-span-2"
            label="First day of your last period (optional)"
            type="date"
            max={today}
            value={last}
            onChange={(e) => setLast(e.target.value)}
          />
        ) : null}
        {error ? (
          <div className="sm:col-span-2">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <Button type="submit" loading={busy} icon={<HeartPulse className="h-4 w-4" />}>
            {busy ? "Saving..." : initial ? "Save" : "Start tracking"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
