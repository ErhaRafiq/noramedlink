"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api } from "@/lib/api";
import type { Consultation, IcdCode } from "@/lib/types";

const STATUS_LABEL: Record<string, string> = { candidate: "Suggested", confirmed: "Confirmed by you", rejected: "Rejected", superseded: "Replaced by newer symptoms" };

/** ICD-10-CM search for a diagnosis the doctor chooses themselves. */
function IcdSearch({ busy, onAdd }: { busy: boolean; onAdd: (code: string) => void }) {
  const [query, setQuery] = useState("");
  const text = useDebouncedValue(query.trim(), 300);
  const [items, setItems] = useState<IcdCode[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (text.length < 3) return;
    const controller = new AbortController();
    api
      .searchIcd10(text, controller.signal)
      .then((r) => {
        setItems(r.items);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [text]);

  const shown = text.length < 3 ? [] : items;
  return (
    <div className="space-y-2">
      <TextField label="Add your own diagnosis (search ICD-10-CM)" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="for example hypertension" hint="Type at least 3 letters." />
      {failed ? <Alert tone="error">The code search failed. Try again.</Alert> : null}
      {shown.length > 0 ? (
        <ul className="divide-y divide-line rounded-control border border-line">
          {shown.map((c) => (
            <li key={c.code} className="flex items-center justify-between gap-3 p-3">
              <span className="min-w-0 break-words text-sm">
                <strong>{c.code}</strong> {c.description}
              </span>
              <Button size="sm" variant="secondary" disabled={busy} icon={<Search className="h-4 w-4" />} onClick={() => onAdd(c.code)}>
                Use this
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Suggested diagnoses are code matches for the reported words, not a prediction. Only the doctor's confirmation counts. */
export function ConsultDiagnoses({ consultation, busy, onDecide, onAdd }: {
  consultation: Consultation;
  busy: string | null;
  onDecide: (id: number, action: "confirm" | "reject") => void;
  onAdd: (code: string) => void;
}) {
  const needs = consultation.diagnosis_blocked?.needs ?? consultation.extraction.assessment?.needs ?? [];
  const live = consultation.diagnoses.filter((d) => d.status !== "superseded");
  return (
    <div className="space-y-4">
      <Alert tone="info">{consultation.classifier.note}</Alert>
      {needs.length > 0 ? (
        <Alert tone="warning">
          <p className="font-semibold">More input is needed for suggestions</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {needs.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {live.length === 0 ? <p className="text-sm text-ink-muted">No diagnosis is suggested yet. You can add your own below.</p> : null}
      <ul className="space-y-3">
        {live.map((d) => (
          <li key={d.id} className="rounded-control border border-line p-4">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm text-ink">{d.code}</strong>
              <span className="min-w-0 break-words text-sm text-ink">{d.description}</span>
              <Badge tone={d.status === "confirmed" ? "success" : d.status === "rejected" ? "neutral" : "info"}>{STATUS_LABEL[d.status] ?? d.status}</Badge>
            </div>
            {d.evidence.length > 0 ? <p className="mt-1 text-xs text-ink-muted">Evidence: {d.evidence.join("; ")}</p> : null}
            {d.words_found !== null ? <p className="mt-1 text-xs text-ink-muted">{Math.round(d.words_found)}% of the reported words appear in the code text (not a probability).</p> : null}
            {d.status === "candidate" || d.status === "rejected" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" loading={busy === `dx-${d.id}`} disabled={busy !== null} onClick={() => onDecide(d.id, "confirm")}>
                  Confirm this diagnosis
                </Button>
                {d.status === "candidate" ? (
                  <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => onDecide(d.id, "reject")}>
                    Reject
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <IcdSearch busy={busy !== null} onAdd={onAdd} />
    </div>
  );
}
