"use client";

import { CalendarClock, CheckCircle2, ClipboardCheck, FileText, Upload } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { PageContainer, PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { api, ApiError } from "@/lib/api";
import { MAX_UPLOAD_BYTES, UPLOAD_ACCEPT } from "@/lib/image";
import type { TestOrderItem, TestUrgency } from "@/lib/types";

const URGENCY: Record<TestUrgency, { label: string; tone: BadgeTone }> = {
  routine: { label: "Routine", tone: "neutral" },
  soon: { label: "Soon", tone: "warning" },
  urgent: { label: "Urgent", tone: "danger" },
};
const day = (iso: string) => new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function TestRow({ test, onChanged, onError }: { test: TestOrderItem; onChanged: () => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState<"done" | "upload" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const finished = test.status !== "suggested";
  const overdue = !finished && test.due_date !== null && new Date(test.due_date + "T23:59:59") < new Date();

  async function run(kind: "done" | "upload", work: () => Promise<unknown>) {
    setBusy(kind);
    try {
      await work();
      onChanged();
    } catch (caught) {
      onError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
      onError("That file is larger than 25 MB.");
      return;
    }
    await run("upload", async () => {
      const form = new FormData();
      form.append("file", file);
      form.append("title", `${test.name} result`);
      form.append("category", "auto");
      form.append("kind", "auto");
      const report = await api.uploadReport(form); // the normal report upload: it appears under My reports too
      await api.attachTestResult(test.id, report.id);
    });
  }

  return (
    <li className="rounded-card border border-line bg-white p-4">
      <div className="flex flex-wrap items-start gap-2">
        {finished ? <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" aria-hidden /> : null}
        <div className="min-w-0 flex-1">
          <h2 className={`break-words text-base font-semibold ${test.status === "cancelled" ? "text-ink-muted line-through" : "text-ink"}`}>{test.name}</h2>
          <p className="text-xs text-ink-muted">Suggested by {test.doctor_name}</p>
        </div>
        <Badge tone={URGENCY[test.urgency].tone}>{URGENCY[test.urgency].label}</Badge>
        {test.is_new ? <Badge tone="info">New</Badge> : null}
        {test.status === "done" ? <Badge tone="success">Done</Badge> : null}
        {test.status === "cancelled" ? <Badge>Cancelled by your doctor</Badge> : null}
      </div>
      <p className="mt-2 text-sm text-slate-700"><strong>Why:</strong> {test.reason}</p>
      {test.prep ? <p className="mt-1 text-sm text-slate-700"><strong>Preparation:</strong> {test.prep}</p> : null}
      {test.due_date ? (
        <p className={`mt-1 flex items-center gap-1.5 text-sm ${overdue ? "font-medium text-amber-700" : "text-slate-700"}`}>
          <CalendarClock className="h-4 w-4" aria-hidden /> Due by {day(test.due_date)}
          {overdue ? " (past due)" : ""}
        </p>
      ) : null}
      {test.urgency === "urgent" && !finished ? (
        <p className="mt-2 text-xs text-ink-muted">If you feel very unwell, do not wait for the test: call 1122 or go to the nearest emergency department.</p>
      ) : null}
      {test.report ? (
        <Link href={`/dashboard/patient/reports/${test.report.id}`} className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-brand-blue underline">
          <FileText className="h-4 w-4" aria-hidden /> Result: {test.report.title}
        </Link>
      ) : null}
      {!finished ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={busy === "done"} disabled={busy !== null} onClick={() => void run("done", () => api.markTestDone(test.id))}>
            {busy === "done" ? "Saving..." : "Mark done"}
          </Button>
          <Button size="sm" icon={<Upload className="h-4 w-4" aria-hidden />} loading={busy === "upload"} disabled={busy !== null} onClick={() => input.current?.click()}>
            {busy === "upload" ? "Uploading..." : "Upload result"}
          </Button>
          <input
            ref={input}
            type="file"
            className="hidden"
            aria-label={`Result file for ${test.name}`}
            accept={UPLOAD_ACCEPT}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

/** /dashboard/patient/tests: tests the patient's doctors suggested, as a checklist. */
export function TestsView() {
  const guard = useAuthGuard("patient");
  if (guard.status === "checking") return <PageLoader message="Checking your session..." />;
  if (guard.status === "error") return <ErrorState message={guard.message} />;
  return <Content />;
}

function Content() {
  const [rows, setRows] = useState<TestOrderItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let live = true;
    api.myTests()
      .then((page) => {
        if (!live) return;
        setRows(page.items);
        setError(null);
      })
      .catch((caught) => live && setError(caught instanceof ApiError ? caught.message : "We could not load your tests."));
    return () => {
      live = false;
    };
  }, [version]);
  useEffect(() => {
    void api.markTestsSeen().catch(() => undefined);
  }, []);

  const todo = rows?.filter((t) => t.status === "suggested") ?? [];
  const rest = rows?.filter((t) => t.status !== "suggested") ?? [];
  const list = (items: TestOrderItem[]) => (
    <ul className="space-y-3">
      {items.map((t) => (
        <TestRow key={t.id} test={t} onChanged={() => load()} onError={setProblem} />
      ))}
    </ul>
  );

  return (
    <PageContainer calm>
      <PageHeader eyebrow="My care" title="My tests" description="Tests your doctors asked for. Upload the result when you have it, and it also goes into My reports." />
      {problem ? <Alert tone="error" className="mb-4">{problem}</Alert> : null}
      {error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : rows === null ? (
        <div className="space-y-4" role="status" aria-label="Loading your tests">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No tests yet" description="When a doctor suggests a test, it appears here and you get a notification." />
      ) : (
        <div className="space-y-6">
          <section aria-label="Tests to do" className="space-y-3">
            <h2 className="text-sm font-semibold text-ink">To do ({todo.length})</h2>
            {todo.length > 0 ? list(todo) : <Card><p className="text-sm text-ink-muted">Nothing to do right now.</p></Card>}
          </section>
          {rest.length > 0 ? (
            <section aria-label="Finished tests" className="space-y-3">
              <h2 className="text-sm font-semibold text-ink">Finished</h2>
              {list(rest)}
            </section>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
