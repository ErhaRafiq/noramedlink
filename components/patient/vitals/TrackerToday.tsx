"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, Plus } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/field";
import type { ActionResult } from "@/hooks/vitals/use-vitals";
import { SUGAR_CONTEXTS, describeReading, toneOf, whenText } from "@/lib/vitals";
import type { SugarContext, VitalReadingInput, VitalTrackerToday, VitalWarning, VitalsOverview } from "@/lib/types";

function Warnings({ warnings }: { warnings: VitalWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="mt-4 space-y-2">
      {warnings.map((warning) => (
        <Alert key={warning.code} tone={warning.level === "urgent" ? "error" : "warning"} title={warning.title}>
          {warning.text}
        </Alert>
      ))}
    </div>
  );
}

/** Blood pressure or sugar: the last reading with its category, any advisory warning, and a "log now" form. */
export function ReadingToday({
  kind,
  today,
  busy,
  onAdd,
}: {
  kind: "bp" | "sugar";
  today: VitalTrackerToday;
  busy: string | null;
  onAdd: (input: VitalReadingInput) => Promise<ActionResult>;
}) {
  const [top, setTop] = useState("");
  const [bottom, setBottom] = useState("");
  const [glucose, setGlucose] = useState("");
  const [context, setContext] = useState<SugarContext>("fasting");
  const [error, setError] = useState("");
  const last = today.last;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    let input: VitalReadingInput;
    if (kind === "bp") {
      const systolic = Number(top);
      const diastolic = Number(bottom);
      if (!Number.isInteger(systolic) || !Number.isInteger(diastolic) || systolic < 50 || diastolic < 30) {
        setError("Enter both numbers, for example 120 and 80.");
        return;
      }
      if (systolic <= diastolic) {
        setError("The upper number must be higher than the lower number.");
        return;
      }
      input = { kind: "bp", systolic, diastolic };
    } else {
      const value = Number(glucose);
      if (!Number.isFinite(value) || value < 20 || value > 600) {
        setError("Enter your sugar in mg/dL, for example 110.");
        return;
      }
      input = { kind: "sugar", glucose_mg_dl: value, context };
    }
    const result = await onAdd(input);
    if (!result.ok) setError(result.message);
    else {
      setTop("");
      setBottom("");
      setGlucose("");
    }
  }

  return (
    <Card>
      <p className="section-eyebrow">Today</p>
      {last ? (
        <div className="mt-1">
          <p className="text-3xl font-semibold tracking-tight text-ink">{describeReading(last)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            {last.category ? <Badge tone={toneOf(last.category)}>{last.category.label}</Badge> : null}
            {last.context_label ? <span>{last.context_label}</span> : null}
            <span>{whenText(last.measured_at)}</span>
            {last.earlier_entry ? <span>(earlier entry)</span> : null}
          </div>
          {!today.logged_today ? <p className="mt-2 text-sm text-ink-muted">Nothing logged today yet.</p> : null}
        </div>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">No readings yet. Log your first one below.</p>
      )}
      {today.paused_note ? (
        <Alert tone="info" className="mt-4">
          {today.paused_note}
        </Alert>
      ) : null}
      <Warnings warnings={today.warnings} />
      <form className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(event) => void submit(event)} noValidate>
        {kind === "bp" ? (
          <>
            <TextField label="Upper number (systolic)" inputMode="numeric" value={top} onChange={(e) => setTop(e.target.value)} placeholder="120" />
            <TextField label="Lower number (diastolic)" inputMode="numeric" value={bottom} onChange={(e) => setBottom(e.target.value)} placeholder="80" />
          </>
        ) : (
          <>
            <TextField label="Sugar (mg/dL)" inputMode="decimal" value={glucose} onChange={(e) => setGlucose(e.target.value)} placeholder="110" />
            <SelectField label="When" value={context} onChange={(e) => setContext(e.target.value as SugarContext)}>
              {SUGAR_CONTEXTS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </SelectField>
          </>
        )}
        <Button type="submit" loading={busy === "reading"} disabled={busy !== null} icon={<Plus className="h-4 w-4" />}>
          {busy === "reading" ? "Saving..." : "Log now"}
        </Button>
      </form>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
    </Card>
  );
}

/** Weight and BMI: the last weight, the BMI in gentle words, any advisory warning, and a "log now" weight form. */
export function WeightToday({ weight, pregnant, busy, onAdd }: { weight: VitalsOverview["weight"]; pregnant: boolean; busy: string | null; onAdd: (kg: number) => Promise<ActionResult> }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const kg = Number(value);
    if (!Number.isFinite(kg) || kg < 2 || kg > 350) {
      setError("Enter your weight in kg, for example 64.5.");
      return;
    }
    const result = await onAdd(kg);
    if (!result.ok) setError(result.message);
    else setValue("");
  }

  return (
    <Card>
      <p className="section-eyebrow">Today</p>
      {weight.last_kg !== null ? (
        <div className="mt-1">
          <p className="text-3xl font-semibold tracking-tight text-ink">{weight.last_kg} kg</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            {weight.bmi !== null ? <span>BMI {weight.bmi}</span> : <span>Add your height to see your BMI</span>}
            {weight.band ? <Badge tone={toneOf(weight.band)}>{weight.band.label}</Badge> : null}
            {weight.last_date ? <span>{new Date(weight.last_date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span> : null}
          </div>
          {weight.band_note ? <p className="mt-2 text-sm text-ink-muted">BMI category: {weight.band_note}.</p> : null}
        </div>
      ) : (
        <p className="mt-1 text-sm text-ink-muted">No weight yet. Log your first one below.</p>
      )}
      {pregnant ? (
        <Alert tone="info" className="mt-4">
          BMI is paused while your profile says you are pregnant. Your weight is still recorded.
        </Alert>
      ) : null}
      <Warnings warnings={weight.warnings} />
      <p className="mt-4 flex items-start gap-2 text-xs text-ink-muted">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
        Height and older weights are kept under &quot;Weight and height&quot; on your dashboard. Your doctor can see the same record.
      </p>
      <form className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(event) => void submit(event)} noValidate>
        <TextField label="Weight today (kg)" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="64.5" />
        <Button type="submit" loading={busy === "weight"} disabled={busy !== null} icon={<Plus className="h-4 w-4" />}>
          {busy === "weight" ? "Saving..." : "Log now"}
        </Button>
      </form>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
    </Card>
  );
}
