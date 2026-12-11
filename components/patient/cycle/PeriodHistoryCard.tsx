"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TextField } from "@/components/ui/field";
import { ErrorState } from "@/components/ui/spinner";
import { SkeletonCard } from "@/components/ui/skeleton";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { api } from "@/lib/api";
import { isoDate, prettyDate } from "@/lib/cycle";
import type { CyclePeriod, Page } from "@/lib/types";

type Input = { start_date: string; end_date?: string | null };

/** Past periods: add, change and remove. The server rejects future dates, overlaps and periods over 15 days. */
export function PeriodHistoryCard({
  version,
  busy,
  onAdd,
  onChange,
  onRemove,
}: {
  version: number;
  busy: boolean;
  onAdd: (input: Input) => Promise<ActionResult>;
  onChange: (id: number, input: Input) => Promise<ActionResult>;
  onRemove: (id: number) => Promise<ActionResult>;
}) {
  const [page, setPage] = useState<Page<CyclePeriod> | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [removing, setRemoving] = useState<CyclePeriod | null>(null);
  const [formError, setFormError] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const today = isoDate(new Date());

  const load = useCallback(() => api.cyclePeriods({ limit: 24 }), []);
  useEffect(() => {
    let current = true;
    load()
      .then((data) => {
        if (!current) return;
        setPage(data);
        setError("");
      })
      .catch((err: unknown) => {
        if (current) setError(err instanceof Error ? err.message : "Your periods could not be loaded.");
      });
    return () => {
      current = false;
    };
  }, [load, version, attempt]);

  function open(period: CyclePeriod | "new") {
    setFormError("");
    setEditing(period === "new" ? "new" : period.id);
    setStart(period === "new" ? "" : period.start_date);
    setEnd(period === "new" ? "" : (period.end_date ?? ""));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!start) return setFormError("Choose the first day of the period.");
    const input = { start_date: start, end_date: end || null };
    const result = editing === "new" ? await onAdd(input) : await onChange(editing as number, input);
    if (result.ok) setEditing(null);
    else setFormError(result.message);
  }

  return (
    <Card>
      <CardHeader
        eyebrow="History"
        title="Your periods"
        description="Add a past period, or fix one. Leave the end date empty if it is still going."
        action={
          <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => open("new")} disabled={busy}>
            Add a period
          </Button>
        }
      />
      {editing !== null ? (
        <form onSubmit={submit} className="mb-5 grid gap-4 rounded-control border border-line bg-surface-soft p-4 sm:grid-cols-2" noValidate>
          <TextField label="First day" type="date" max={today} value={start} onChange={(e) => setStart(e.target.value)} />
          <TextField label="Last day (optional)" type="date" max={today} min={start || undefined} value={end} onChange={(e) => setEnd(e.target.value)} />
          {formError ? (
            <div className="sm:col-span-2">
              <Alert tone="error">{formError}</Alert>
            </div>
          ) : null}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" loading={busy}>
              {busy ? "Saving..." : "Save period"}
            </Button>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {error ? (
        <ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : !page ? (
        <SkeletonCard lines={3} className="border-0 p-0 shadow-none" />
      ) : page.items.length === 0 ? (
        <EmptyState title="No periods logged yet" description="Tap “My period started today” or add a past period." />
      ) : (
        <ul className="divide-y divide-line">
          {page.items.map((period) => (
            <li key={period.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-ink">
                  {prettyDate(period.start_date)}
                  {period.end_date ? ` to ${prettyDate(period.end_date)}` : ""}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted">{period.length_days ? `${period.length_days} day${period.length_days === 1 ? "" : "s"}` : <Badge tone="info">Ongoing</Badge>}</p>
              </div>
              <div className="flex flex-shrink-0 gap-1">
                <Button variant="ghost" size="sm" aria-label={`Edit period from ${prettyDate(period.start_date)}`} icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => open(period)} disabled={busy} />
                <Button variant="ghost" size="sm" aria-label={`Delete period from ${prettyDate(period.start_date)}`} icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setRemoving(period)} disabled={busy} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Delete this period?"
        description="It is removed from your history and predictions. This cannot be undone."
        confirmLabel="Delete period"
        pendingLabel="Deleting..."
        pending={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void onRemove(removing.id).then(() => setRemoving(null));
        }}
      />
    </Card>
  );
}
