"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { SYMPTOM_SEVERITIES } from "@/lib/consult";
import type { ConsultationInput, ConsultSymptomInput, ConsultVitalsInput } from "@/lib/types";

type Row = { text: string; duration: string; severity: string };
const EMPTY: Row = { text: "", duration: "", severity: "" };
const VITALS: { key: keyof ConsultVitalsInput; label: string; step?: string }[] = [
  { key: "temperature_c", label: "Temperature (°C)", step: "0.1" },
  { key: "pulse", label: "Pulse (per minute)" },
  { key: "respiratory_rate", label: "Breaths per minute" },
  { key: "spo2", label: "Oxygen saturation (%)" },
  { key: "systolic", label: "Blood pressure, top number" },
  { key: "diastolic", label: "Blood pressure, bottom number" },
];

/** Only what is new today: symptoms, observations and vitals. The history is read from the record. */
export function ConsultSymptomForm({ busy, saved, onSubmit }: { busy: boolean; saved: boolean; onSubmit: (input: ConsultationInput) => void }) {
  const [rows, setRows] = useState<Row[]>([{ ...EMPTY }]);
  const [observations, setObservations] = useState("");
  const [examination, setExamination] = useState("");
  const [vitals, setVitals] = useState<Record<string, string>>({});

  const symptoms: ConsultSymptomInput[] = rows
    .filter((r) => r.text.trim().length >= 2)
    .map((r) => ({ text: r.text.trim(), duration: r.duration.trim() || null, severity: (r.severity || null) as ConsultSymptomInput["severity"] }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const numbers: ConsultVitalsInput = {};
    for (const { key } of VITALS) {
      const raw = vitals[key];
      if (raw !== undefined && raw.trim() !== "") numbers[key] = Number(raw);
    }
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
        {VITALS.map(({ key, label, step }) => (
          <TextField key={key} label={label} type="number" inputMode="decimal" step={step ?? "1"} value={vitals[key] ?? ""} onChange={(e) => setVitals((v) => ({ ...v, [key]: e.target.value }))} />
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <TextAreaField label="Examination findings" rows={3} maxLength={2000} value={examination} onChange={(e) => setExamination(e.target.value)} />
        <TextAreaField label="Other observations" rows={3} maxLength={4000} value={observations} onChange={(e) => setObservations(e.target.value)} />
      </div>
      <Button type="submit" loading={busy} disabled={symptoms.length === 0}>
        {busy ? "Saving..." : saved ? "Update symptoms and re-read" : "Save symptoms and suggest diagnoses"}
      </Button>
    </form>
  );
}
