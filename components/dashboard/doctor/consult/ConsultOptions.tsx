"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { ASSESSMENT_FIELDS } from "@/lib/consult";
import type { ConsultAssessment, ConsultDiagnosis, ConsultOption, ConsultRun } from "@/lib/types";
import { ConsultOptionCard } from "./ConsultOptionCard";

type Decide = (body: { group: string; decision: "select" | "reject"; reason?: string; confirmed: string[] }) => Promise<boolean>;

function Group({ title, options, run, busy, onDecide }: { title: string; options: ConsultOption[]; run: ConsultRun; busy: string | null; onDecide: Decide }) {
  if (options.length === 0) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <ul className="space-y-3">
        {options.map((o) => (
          <ConsultOptionCard key={o.group + o.name} option={o} run={run} busy={busy} onDecide={onDecide} />
        ))}
      </ul>
    </section>
  );
}

/** Medicine options for the confirmed diagnosis. Entries left empty are "not entered", never "no". */
export function ConsultOptions({ diagnosis, run, busy, onRun, onDecide }: {
  diagnosis: ConsultDiagnosis;
  run: ConsultRun | null;
  busy: string | null;
  onRun: (assessment: ConsultAssessment) => void;
  onDecide: Decide;
}) {
  const [values, setValues] = useState<Record<string, string>>({});

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const assessment: ConsultAssessment = {};
    for (const field of ASSESSMENT_FIELDS) {
      const raw = values[field.key];
      if (raw === undefined || raw === "") continue;
      assessment[field.key] = field.type === "yesno" ? raw === "yes" : field.type === "number" ? Number(raw) : raw;
    }
    onRun(assessment);
  }

  const result = run?.result;
  return (
    <div className="space-y-5">
      <p className="text-sm text-ink">
        Confirmed diagnosis: <strong>{diagnosis.code}</strong> {diagnosis.description}
      </p>
      <form onSubmit={submit} className="space-y-4">
        <details>
          <summary className="cursor-pointer text-sm font-medium text-brand-blue">Extra information the record does not hold (optional)</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ASSESSMENT_FIELDS.map((field) =>
              field.type === "number" ? (
                <TextField key={field.key} label={field.label} type="number" min={field.min} max={field.max} value={values[field.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))} />
              ) : (
                <SelectField key={field.key} label={field.label} value={values[field.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}>
                  <option value="">Not entered</option>
                  {field.type === "yesno" ? (
                    <>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                    </>
                  ) : (
                    field.options.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))
                  )}
                </SelectField>
              ),
            )}
          </div>
        </details>
        <Button type="submit" loading={busy === "options"} disabled={busy !== null}>
          {busy === "options" ? "Checking..." : run ? "Run the medicine options again" : "Show medicine options"}
        </Button>
      </form>

      {run && result ? (
        <div className="space-y-5">
          <Alert tone={result.outcome === "candidates" ? "info" : "warning"}>
            <p className="font-semibold">{result.pathway ? `${result.pathway.title} (${result.pathway.guideline})` : "No pathway"}</p>
            <p>{result.message}</p>
            {[...result.gates, ...result.notes].map((g, i) => (g.message ? <p key={i} className="mt-1">{g.message}</p> : null))}
          </Alert>
          <Group title="Options to consider, safest and best-supported first" options={result.candidates} run={run} busy={busy} onDecide={onDecide} />
          <Group title="More information is needed" options={result.needs_information} run={run} busy={busy} onDecide={onDecide} />
          <Group title="Cannot be selected: contraindication detected" options={result.blocked} run={run} busy={busy} onDecide={onDecide} />
          <Group title="Not offered for this patient" options={result.not_offered} run={run} busy={busy} onDecide={onDecide} />
          <p className="text-xs text-ink-muted">{result.ranking_note}</p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-ink-muted">
            {run.policy.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <Alert tone="info">{run.next_step}</Alert>
          <p className="text-xs text-ink-muted">{result.kb.notice}</p>
          <p className="text-xs font-medium text-ink">{result.disclaimer}</p>
        </div>
      ) : null}
    </div>
  );
}
