"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, FileText, Plus, Trash2 } from "lucide-react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { TestCatalogue, TestInput, TestOrderItem, TestUrgency } from "@/lib/types";

const URGENCY: Record<TestUrgency, { label: string; tone: BadgeTone }> = {
  routine: { label: "Routine", tone: "neutral" },
  soon: { label: "Soon", tone: "warning" },
  urgent: { label: "Urgent", tone: "danger" },
};
const STATUS: Record<string, string> = { suggested: "To do", done: "Done", cancelled: "Cancelled" };
const CUSTOM = "__custom";
const blank = (): TestInput & { pick: string } => ({ pick: "", name: "", reason: "", urgency: "routine", prep: "", due_date: "", diagnosis_id: null });
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function SuggestForm({ patientId, catalogue, onDone, onCancel }: { patientId: number; catalogue: TestCatalogue | null; onDone: () => void; onCancel: () => void }) {
  const [rows, setRows] = useState([blank()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (i: number, change: Partial<ReturnType<typeof blank>>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...change } : r)));

  async function submit() {
    setError(null);
    if (rows.some((r) => r.name.trim().length < 2 || r.reason.trim().length < 3)) {
      setError("Each test needs a name and a reason.");
      return;
    }
    setBusy(true);
    try {
      await api.suggestTests(
        patientId,
        rows.map((r) => ({ name: r.name.trim(), reason: r.reason.trim(), urgency: r.urgency, prep: r.prep?.trim() || null, due_date: r.due_date || null, diagnosis_id: null })),
      );
      onDone();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "We could not send these tests. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {error ? <Alert tone="error">{error}</Alert> : null}
      {rows.map((row, i) => (
        <fieldset key={i} className="space-y-3 rounded-control border border-line p-4">
          <legend className="px-1 text-sm font-semibold text-ink">Test {i + 1}</legend>
          <SelectField
            label="Choose a test"
            value={row.pick}
            onChange={(e) => {
              const found = catalogue?.items.find((t) => t.name === e.target.value);
              patch(i, found ? { pick: found.name, name: found.name, prep: found.prep } : { pick: e.target.value, name: "", prep: "" });
            }}
          >
            <option value="">Select...</option>
            {catalogue?.items.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
              </option>
            ))}
            <option value={CUSTOM}>Another test (type it)</option>
          </SelectField>
          {row.pick === CUSTOM ? <TextField label="Test name" value={row.name} onChange={(e) => patch(i, { name: e.target.value })} maxLength={160} /> : null}
          <TextAreaField label="Why it is needed" value={row.reason} onChange={(e) => patch(i, { reason: e.target.value })} rows={2} maxLength={1000} />
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label="Urgency" value={row.urgency} onChange={(e) => patch(i, { urgency: e.target.value as TestUrgency })}>
              <option value="routine">Routine</option>
              <option value="soon">Soon</option>
              <option value="urgent">Urgent</option>
            </SelectField>
            <TextField label="Due by (optional)" type="date" value={row.due_date ?? ""} onChange={(e) => patch(i, { due_date: e.target.value })} />
          </div>
          <TextAreaField label="Fasting or preparation" value={row.prep ?? ""} onChange={(e) => patch(i, { prep: e.target.value })} rows={2} maxLength={1000} />
          {rows.length > 1 ? (
            <Button type="button" size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" aria-hidden />} onClick={() => setRows((all) => all.filter((_, n) => n !== i))}>
              Remove this test
            </Button>
          ) : null}
        </fieldset>
      ))}
      {catalogue?.note ? <p className="text-xs text-ink-muted">{catalogue.note}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" icon={<Plus className="h-4 w-4" aria-hidden />} disabled={rows.length >= 15 || busy} onClick={() => setRows((all) => [...all, blank()])}>
          Add another test
        </Button>
        <Button type="submit" loading={busy}>
          {busy ? "Sending..." : "Suggest to patient"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The patient's Tests tab: tests suggested so far, with results the patient uploaded, and the form to suggest more. */
export function TestsCard({ patientId, patientName }: { patientId: number; patientName: string }) {
  const [rows, setRows] = useState<TestOrderItem[] | null>(null);
  const [catalogue, setCatalogue] = useState<TestCatalogue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    api.doctorTests(patientId)
      .then((page) => {
        if (!live) return;
        setRows(page.items);
        setError(null);
      })
      .catch((caught) => live && setError(caught instanceof ApiError ? caught.message : "We could not load the tests."));
    return () => {
      live = false;
    };
  }, [patientId, version]);
  useEffect(() => {
    let live = true;
    api.testCatalogue().then((c) => live && setCatalogue(c)).catch(() => live && setCatalogue(null));
    return () => {
      live = false;
    };
  }, []);

  async function cancel(id: number) {
    setBusyId(id);
    try {
      await api.cancelTest(patientId, id);
      load();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "We could not cancel this test.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card id="tests">
      <CardHeader
        eyebrow="Tests"
        title={`Tests for ${patientName}`}
        description="Tests you suggest appear in the patient's My tests list. When they upload a result, you get a notification."
        action={
          adding ? null : (
            <Button size="sm" icon={<ClipboardCheck className="h-4 w-4" aria-hidden />} onClick={() => setAdding(true)}>
              Suggest tests
            </Button>
          )
        }
      />
      {adding ? (
        <SuggestForm
          patientId={patientId}
          catalogue={catalogue}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            load();
          }}
        />
      ) : error ? (
        <Alert tone="error">{error}</Alert>
      ) : rows === null ? (
        <div role="status" aria-label="Loading tests" className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No tests suggested yet" description="Use Suggest tests to ask the patient for a lab test or scan." />
      ) : (
        <ul className="space-y-3">
          {rows.map((t) => (
            <li key={t.id} className="rounded-control border border-line p-4">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold text-ink">{t.name}</p>
                  <p className="text-xs text-ink-muted">
                    {t.mine ? "You" : t.doctor_name} · {when(t.created_at)}
                    {t.due_date ? ` · due ${when(t.due_date)}` : ""}
                  </p>
                </div>
                <Badge tone={URGENCY[t.urgency].tone}>{URGENCY[t.urgency].label}</Badge>
                <Badge tone={t.status === "done" ? "success" : "neutral"}>{STATUS[t.status]}</Badge>
              </div>
              <p className="mt-2 text-sm text-slate-700">{t.reason}</p>
              {t.report ? (
                <Link href={`/dashboard/doctor/patients/${patientId}/reports`} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-brand-blue underline">
                  <FileText className="h-4 w-4" aria-hidden /> Result uploaded: {t.report.title}
                </Link>
              ) : null}
              {t.mine && t.status === "suggested" ? (
                <div className="mt-2">
                  <Button size="sm" variant="ghost" loading={busyId === t.id} disabled={busyId !== null} onClick={() => void cancel(t.id)}>
                    {busyId === t.id ? "Cancelling..." : "Cancel this test"}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
