"use client";

import { useCallback, useEffect, useState } from "react";
import { History, PenLine, Stethoscope } from "lucide-react";

import { RichNotes, hasNotes } from "@/components/care/RichNotes";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { DoctorDiagnosis } from "@/lib/types";
import { DiagnosisForm } from "./DiagnosisForm";

const SEVERITY: Record<string, BadgeTone> = { mild: "success", moderate: "warning", severe: "danger" };
const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft (only you can see it)", tone: "neutral" },
  published: { label: "Shared with the patient", tone: "info" },
  resolved: { label: "Resolved", tone: "success" },
};
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function Item({ row, onEdit, onChanged, patientId }: { row: DoctorDiagnosis; onEdit: () => void; onChanged: (d: DoctorDiagnosis) => void; patientId: number }) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState<DoctorDiagnosis | null>(null);
  const [busy, setBusy] = useState<"publish" | "resolve" | null>(null);
  const [confirmResolve, setConfirmResolve] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !full) {
      try {
        setFull(await api.doctorDiagnosis(patientId, row.id)); // opening is recorded in the patient's access history
      } catch (caught) {
        setError(caught instanceof ApiError ? caught.message : "We could not open this diagnosis.");
      }
    }
  }

  async function act(kind: "publish" | "resolve") {
    setBusy(kind);
    setError(null);
    try {
      const saved = kind === "publish" ? await api.publishDiagnosis(patientId, row.id) : await api.resolveDiagnosis(patientId, row.id);
      setFull(saved);
      onChanged(saved);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      setBusy(null);
      setConfirmResolve(false);
    }
  }

  const shown = full ?? row;
  const c = shown.current;
  return (
    <li className="rounded-control border border-line p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold text-ink">{c.title}</p>
          <p className="text-xs text-ink-muted">
            {row.mine ? "You" : row.doctor_name} · {when(row.created_at)} · version {row.version}
            {c.icd_code ? ` · ${c.icd_code}` : ""}
          </p>
        </div>
        <Badge tone={SEVERITY[c.severity]}>{c.severity}</Badge>
        <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>
      </div>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => void toggle()} aria-expanded={open}>
          {open ? "Hide details" : "View details"}
        </Button>
        {row.mine && row.status !== "resolved" ? (
          <Button size="sm" variant="secondary" icon={<PenLine className="h-4 w-4" aria-hidden />} onClick={onEdit}>
            Edit
          </Button>
        ) : null}
        {row.mine && row.status === "draft" ? (
          <Button size="sm" loading={busy === "publish"} disabled={busy !== null} onClick={() => void act("publish")}>
            {busy === "publish" ? "Publishing..." : "Publish to patient"}
          </Button>
        ) : null}
        {row.mine && row.status === "published" ? (
          <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => setConfirmResolve(true)}>
            Mark resolved
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="mt-4 space-y-3 border-t border-line pt-4 text-sm">
          {!full && !error ? <Skeleton className="h-20 w-full" /> : null}
          <p className="text-ink">{c.patient_summary}</p>
          {c.symptoms.length > 0 ? <p><strong>Symptoms:</strong> {c.symptoms.join(", ")}</p> : null}
          {hasNotes(c.notes_doc) ? <RichNotes doc={c.notes_doc} /> : null}
          {c.advice ? <p><strong>Lifestyle advice:</strong> {c.advice}</p> : null}
          {c.follow_up_date ? <p><strong>Follow-up:</strong> {when(c.follow_up_date)}</p> : null}
          {shown.medicines.length > 0 ? (
            <p><strong>Medicines:</strong> {shown.medicines.flatMap((m) => m.items.map((i) => i.medicine)).join(", ")}</p>
          ) : null}
          {full?.versions && full.versions.length > 1 ? (
            <div>
              <p className="flex items-center gap-1.5 font-semibold text-ink"><History className="h-4 w-4" aria-hidden /> Version history</p>
              <ul className="mt-1 space-y-1 text-xs text-ink-muted">
                {full.versions.map((v) => (
                  <li key={v.version}>
                    Version {v.version}{v.created_at ? `, ${when(v.created_at)}` : ""}: {v.title}
                    {v.change_note ? ` (${v.change_note})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={confirmResolve}
        title="Mark this diagnosis as resolved?"
        description="The patient will still see it, marked resolved. A resolved diagnosis cannot be edited."
        confirmLabel="Mark resolved"
        pendingLabel="Saving..."
        pending={busy === "resolve"}
        tone="primary"
        onConfirm={() => void act("resolve")}
        onCancel={() => setConfirmResolve(false)}
      />
    </li>
  );
}

/** The patient's Diagnoses tab: every shared diagnosis, your own drafts, and the form to write one. */
export function DiagnosesCard({ patientId, patientName, doctorId }: { patientId: number; patientName: string; doctorId: number }) {
  const [rows, setRows] = useState<DoctorDiagnosis[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ existing: DoctorDiagnosis | null } | null>(null);

  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    api.doctorDiagnoses(patientId)
      .then((page) => {
        if (!live) return;
        setRows(page.items);
        setError(null);
      })
      .catch((caught) => live && setError(caught instanceof ApiError ? caught.message : "We could not load the diagnoses."));
    return () => {
      live = false;
    };
  }, [patientId, version]);

  return (
    <Card id="diagnoses">
      <CardHeader
        eyebrow="Diagnoses"
        title={`Diagnoses for ${patientName}`}
        description="Written by doctors, shared with the patient when published. Each change keeps the earlier version."
        action={
          form ? null : (
            <Button size="sm" icon={<Stethoscope className="h-4 w-4" aria-hidden />} onClick={() => setForm({ existing: null })}>
              Write diagnosis
            </Button>
          )
        }
      />
      {form ? (
        <DiagnosisForm
          key={form.existing?.id ?? "new"}
          patientId={patientId}
          doctorId={doctorId}
          existing={form.existing}
          onCancel={() => setForm(null)}
          onDone={() => {
            setForm(null);
            load();
          }}
        />
      ) : error ? (
        <Alert tone="error">
          {error}{" "}
          <button type="button" className="underline" onClick={() => load()}>
            Try again
          </button>
        </Alert>
      ) : rows === null ? (
        <div role="status" aria-label="Loading diagnoses" className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={Stethoscope} title="No diagnoses yet" description="Use Write diagnosis to add the first one. Nothing is shared until you publish it." />
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <Item
              key={row.id}
              row={row}
              patientId={patientId}
              onEdit={() =>
                void api.doctorDiagnosis(patientId, row.id).then((d) => setForm({ existing: d })).catch(() => setError("We could not open this diagnosis."))
              }
              onChanged={() => load()}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}
