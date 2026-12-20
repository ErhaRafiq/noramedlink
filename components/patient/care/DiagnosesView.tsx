"use client";

import { CalendarPlus, ChevronDown, ChevronUp, Pill, Stethoscope } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { RichNotes, hasNotes } from "@/components/care/RichNotes";
import { PageContainer, PageHeader } from "@/components/layout/PageHeader";
import { AddToReminders } from "@/components/patient/care/AddToReminders";
import { Avatar } from "@/components/ui/avatar";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { api, ApiError } from "@/lib/api";
import type { PatientDiagnosis } from "@/lib/types";

const SEVERITY: Record<string, { label: string; tone: BadgeTone }> = {
  mild: { label: "Mild", tone: "success" },
  moderate: { label: "Moderate", tone: "warning" },
  severe: { label: "Severe", tone: "danger" },
};
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

function DiagnosisCard({ row, onOpened }: { row: PatientDiagnosis; onOpened: () => void }) {
  const [open, setOpen] = useState(false);
  const c = row.current;
  const severity = SEVERITY[c.severity];
  const more = hasNotes(c.notes_doc) || c.symptoms.length > 0;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && row.is_new) void api.myDiagnosis(row.id).then(onOpened).catch(() => undefined); // marks it as read
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <Avatar name={row.doctor_name} src={row.doctor_id ? `/api/backend/avatars/${row.doctor_id}` : null} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-muted">
            {row.doctor_name} · {row.published_at ? day(row.published_at) : ""}
          </p>
          <h2 className="break-words text-lg font-semibold text-ink">{c.title}</h2>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={severity.tone}>{severity.label}</Badge>
          {row.is_new ? <Badge tone="info">New</Badge> : null}
          {row.status === "resolved" ? <Badge tone="success">Resolved</Badge> : null}
        </div>
      </div>

      <p className="text-base leading-7 text-ink">{c.patient_summary}</p>

      {open ? (
        <div className="space-y-4 border-t border-line pt-4">
          {c.symptoms.length > 0 ? (
            <p className="text-sm">
              <strong>Symptoms noted:</strong> {c.symptoms.join(", ")}
            </p>
          ) : null}
          {hasNotes(c.notes_doc) ? <RichNotes doc={c.notes_doc} /> : null}
        </div>
      ) : null}
      {more ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-brand-blue"
        >
          {open ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
          {open ? "Show less" : "Read more"}
        </button>
      ) : null}

      {row.medicines.length > 0 ? (
        <section aria-label="Medicines" className="rounded-control border border-line p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Pill className="h-4 w-4" aria-hidden /> Medicines from your doctor
          </h3>
          <ul className="mt-2 space-y-2 text-sm">
            {row.medicines.flatMap((m) =>
              m.items.map((i, n) => (
                <li key={`${m.id}-${n}`} className="break-words">
                  <strong>{i.medicine}</strong>: {i.how_to_take}
                  {i.duration ? `, ${i.duration}` : ""}
                  {i.instructions ? `. ${i.instructions}` : ""}
                </li>
              )),
            )}
          </ul>
          <AddToReminders medicines={row.medicines.flatMap((m) => m.items)} />
        </section>
      ) : null}

      {c.advice ? (
        <section aria-label="Lifestyle advice">
          <h3 className="text-sm font-semibold text-ink">Lifestyle advice</h3>
          <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{c.advice}</p>
        </section>
      ) : null}

      {c.follow_up_date ? (
        <div className="flex flex-wrap items-center gap-3 rounded-control bg-surface-soft p-3">
          <p className="min-w-0 flex-1 text-sm">
            <strong>Follow-up:</strong> {day(c.follow_up_date)}
          </p>
          {row.doctor_id ? (
            <ButtonLink href={`/doctors?book=${row.doctor_id}`} size="sm" icon={<CalendarPlus className="h-4 w-4" aria-hidden />}>
              Book follow-up
            </ButtonLink>
          ) : null}
        </div>
      ) : null}
      <p className="text-xs text-ink-muted">{row.note}</p>
    </Card>
  );
}

/** /dashboard/patient/diagnoses: what the patient's doctors have shared. Drafts never appear. */
export function DiagnosesView() {
  const guard = useAuthGuard("patient");
  if (guard.status === "checking") return <PageLoader message="Checking your session..." />;
  if (guard.status === "error") return <ErrorState message={guard.message} />;
  return <Content />;
}

function Content() {
  const [rows, setRows] = useState<PatientDiagnosis[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    api.myDiagnoses()
      .then((page) => {
        if (!live) return;
        setRows(page.items);
        setError(null);
      })
      .catch((caught) => live && setError(caught instanceof ApiError ? caught.message : "We could not load your diagnoses."));
    return () => {
      live = false;
    };
  }, [version]);

  return (
    <PageContainer calm>
      <PageHeader
        eyebrow="My care"
        title="My diagnoses"
        description="What your doctors have written for you, in plain words first. You can ask them about anything here."
      />
      {error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : rows === null ? (
        <div className="space-y-4" role="status" aria-label="Loading your diagnoses">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={4} />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="No diagnoses yet"
          description="When a doctor shares a diagnosis with you, it appears here and you get a notification."
          action={<Link href="/doctors" className="text-sm font-medium text-brand-blue underline">Find a doctor</Link>}
        />
      ) : (
        <div className="space-y-5">
          {rows.map((row) => (
            <DiagnosisCard key={row.id} row={row} onOpened={() => load()} />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
