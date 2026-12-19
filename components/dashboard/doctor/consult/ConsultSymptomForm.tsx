"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { SYMPTOM_SEVERITIES } from "@/lib/consult";
import type { ConsultationInput, ConsultSymptomInput, ConsultVitalsInput } from "@/lib/types";

type Row = { text: string; duration: string; severity: string };
const EMPTY: Row = { text: "", duration: "", severity: "" };
const VITALS: { key: keyof ConsultVitalsInput; label: string; min: number; max: number; step?: string }[] = [
  { key: "temperature_c", label: "Temperature (°C)", min: 30, max: 45, step: "0.1" },
  { key: "pulse", label: "Pulse (per minute)", min: 20, max: 250 },
  { key: "respiratory_rate", label: "Breaths per minute", min: 4, max: 80 },
  { key: "spo2", label: "Oxygen saturation (%)", min: 50, max: 100 },
  { key: "systolic", label: "Blood pressure, top number", min: 50, max: 300 },
  { key: "diastolic", label: "Blood pressure, bottom number", min: 30, max: 200 },
];

/** The same limits the server enforces, in words that name the field. Empty means no problems. */
function vitalProblems(vitals: Record<string, string>): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const { key, label, min, max } of VITALS) {
    const raw = vitals[key];
    if (raw === undefined || raw.trim() === "") continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) problems[key] = `${label} must be between ${min} and ${max}.`;
  }
  const top = vitals.systolic?.trim();
  const bottom = vitals.diastolic?.trim();
  if (!problems.systolic && !problems.diastolic) {
    if (Boolean(top) !== Boolean(bottom)) problems[top ? "diastolic" : "systolic"] = "Enter both blood pressure numbers, or neither.";
    else if (top && bottom && Number(top) <= Number(bottom)) problems.systolic = "The top blood pressure number must be higher than the bottom one.";
  }
  return problems;
}

/** Only what is new today: symptoms, observations and vitals. The history is read from the record. */
export function ConsultSymptomForm({ busy, saved, error, onSubmit }: { busy: boolean; saved: boolean; error: string | null; onSubmit: (input: ConsultationInput) => void }) {
  const [rows, setRows] = useState<Row[]>([{ ...EMPTY }]);
  const [observations, setObservations] = useState("");
  const [examination, setExamination] = useState("");
  const [vitals, setVitals] = useState<Record<string, string>>({});

  const symptoms: ConsultSymptomInput[] = rows
    .filter((r) => r.text.trim().length >= 2)
    .map((r) => ({ text: r.text.trim(), duration: r.duration.trim() || null, severity: (r.severity || null) as ConsultSymptomInput["severity"] }));

  const problems = vitalProblems(vitals);
  const [tried, setTried] = useState(false);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    const numbers: ConsultVitalsInput = {};
    for (const { key } of VITALS) {
      const raw = vitals[key];
      if (raw !== undefined && raw.trim() !== "") numbers[key] = Number(raw);
    }
    setTried(false);
    onSubmit({ symptoms, observations: observations.trim() || null, findings: { examination: examination.trim() || null, vitals: numbers } });
  }

  const patch = (index: number, change: Partial<Row>) => setRows((all) => all.map((r, i) => (i === index ? { ...r, ...change } : r)));

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-3">
        {rows.map((row, index) => (
          <div key={index} className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <TextField label={`Symptom ${index + 1}`} value={row.text} maxLength={200} placeholder="for example sore throat" onChange={(e) => patch(index, { text: e.target.value })} />
            <TextField label="How long" value={row.duration} maxLength={60} placeholder="for example 3 days" onChange={(e) => patch(index, { duration: e.target.value })} />
            <SelectField label="Severity" value={row.severity} onChange={(e) => patch(index, { severity: e.target.value })}>
              <option value="">Not entered</option>
              {SYMPTOM_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </SelectField>
            <Button variant="ghost" size="sm" aria-label={`Remove symptom ${index + 1}`} disabled={rows.length === 1} onClick={() => setRows((all) => all.filter((_, i) => i !== index))} icon={<Trash2 className="h-4 w-4" />} />
          </div>
        ))}
        <Button variant="secondary" size="sm" icon={<Plus className="h-4 w-4" />} disabled={rows.length >= 20} onClick={() => setRows((all) => [...all, { ...EMPTY }])}>
          Add a symptom
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {VITALS.map(({ key, label, min, max, step }) => (
          <TextField key={key} label={label} type="number" inputMode="decimal" step={step ?? "1"} hint={`${min} to ${max}`} error={tried ? problems[key] : undefined} value={vitals[key] ?? ""} onChange={(e) => setVitals((v) => ({ ...v, [key]: e.target.value }))} />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <TextAreaField label="Examination findings" rows={3} maxLength={2000} value={examination} onChange={(e) => setExamination(e.target.value)} />
        <TextAreaField label="Other observations" rows={3} maxLength={4000} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <Button type="submit" loading={busy} disabled={symptoms.length === 0}>
        {busy ? "Saving..." : saved ? "Update symptoms and re-read" : "Save symptoms and suggest diagnoses"}
      </Button>
    </form>
  );
}
