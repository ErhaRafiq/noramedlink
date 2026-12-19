"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { SelectField } from "@/components/ui/field";
import { useConsultation } from "@/hooks/doctor/use-consultation";
import { ConsultDiagnoses } from "./ConsultDiagnoses";
import { ConsultHistoryPanel } from "./ConsultHistoryPanel";
import { ConsultOptions } from "./ConsultOptions";
import { ConsultSymptomForm } from "./ConsultSymptomForm";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-line pt-5 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-semibold text-ink">
        <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-soft text-xs">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Consultation decision support for one patient with an active grant: history from the record, new symptoms, a diagnosis
 * the doctor confirms and rule-based medicine options with their sources and safety status. Nothing creates a prescription.
 */
export function ConsultCard({ patientId, patientName }: { patientId: number; patientName: string }) {
  const c = useConsultation(patientId);
  const [chosen, setChosen] = useState<number | null>(null);
  const confirmedAll = c.consultation?.diagnoses.filter((d) => d.status === "confirmed") ?? [];
  const confirmed = confirmedAll.find((d) => d.id === chosen) ?? confirmedAll[0] ?? null;

  return (
    <Card id="consultation">
      <CardHeader
        eyebrow="Decision support"
        title={`Consultation: ${patientName}`}
        description="Enter what is new today. Suggestions are rule-based, cite their sources and need your review. They are not a diagnosis or a prescription."
        action={
          c.consultation ? (
            <Button variant="secondary" size="sm" disabled={c.busy !== null} onClick={c.startOver}>
              Start a new consultation
            </Button>
          ) : null
        }
      />
      <div className="space-y-6">
        {c.error ? <Alert tone="error">{c.error}</Alert> : null}
        <Step n={1} title="History from the record">
          <ConsultHistoryPanel data={c.history} error={c.historyError} onRetry={c.loadHistory} />
        </Step>
        <Step n={2} title="Symptoms and findings today">
          <ConsultSymptomForm key={c.consultation ? "open" : "new"} busy={c.busy === "submit"} saved={c.consultation !== null} error={c.error} onSubmit={(input) => void c.submit(input)} />
        </Step>
        {c.consultation ? (
          <Step n={3} title="Diagnosis (you decide)">
            <ConsultDiagnoses consultation={c.consultation} busy={c.busy} onDecide={(id, action) => void c.decideDiagnosis(id, action)} onAdd={(code) => void c.addDiagnosis(code)} />
          </Step>
        ) : null}
        {confirmed ? (
          <Step n={4} title="Medicine options for the confirmed diagnosis">
            {confirmedAll.length > 1 ? (
              <SelectField label="Diagnosis to show options for" value={confirmed.id} onChange={(e) => setChosen(Number(e.target.value))}>
                {confirmedAll.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} {d.description}
                  </option>
                ))}
              </SelectField>
            ) : null}
            <ConsultOptions key={confirmed.id} diagnosis={confirmed} run={c.run} busy={c.busy} onRun={(a) => void c.runOptions(confirmed.id, a)} onDecide={c.decideOption} />
          </Step>
        ) : null}
        <p className="text-xs text-ink-muted">AI-generated or rule-based suggestions are advisory only: verify with a clinician. Every step is logged.</p>
      </div>
    </Card>
  );
}
