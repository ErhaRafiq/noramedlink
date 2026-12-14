"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useVitalReadings, type ActionResult } from "@/hooks/vitals/use-vitals";
import { describeReading, toneOf, whenText } from "@/lib/vitals";

/** The newest readings with a remove button. To correct one, remove it and log it again. */
export function ReadingsHistory({ kind, version, busy, onRemove }: { kind: "bp" | "sugar"; version: number; busy: string | null; onRemove: (id: number) => Promise<ActionResult> }) {
  const { page, error, loading } = useVitalReadings(kind, version);
  const [removing, setRemoving] = useState<number | null>(null);
  const [removeError, setRemoveError] = useState("");

  async function confirm() {
    if (removing === null) return;
    const result = await onRemove(removing);
    if (!result.ok) setRemoveError(result.message);
    setRemoving(null);
  }

  return (
    <Card>
      <CardHeader eyebrow="History" title="Your readings" description="The newest 20. Your doctor sees a summary only when you allow it (see Privacy below)." />
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : loading || !page ? (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : page.items.length === 0 ? (
        <p className="text-sm text-ink-muted">Nothing logged yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {page.items.map((reading) => (
            <li key={reading.id ?? reading.measured_at} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{describeReading(reading)}</span>
                <span className="block text-xs text-ink-muted">
                  {whenText(reading.measured_at)}
                  {reading.context_label ? ` · ${reading.context_label}` : ""}
                  {reading.note ? ` · ${reading.note}` : ""}
                </span>
              </span>
              {reading.category ? <Badge tone={toneOf(reading.category)}>{reading.category.label}</Badge> : null}
              <Button variant="ghost" size="sm" aria-label={`Remove the reading from ${whenText(reading.measured_at)}`} disabled={busy !== null} icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setRemoving(reading.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {removeError ? <Alert tone="error" className="mt-3">{removeError}</Alert> : null}
      <ConfirmDialog
        open={removing !== null}
        title="Remove this reading?"
        description="It is removed from your history, charts and averages."
        confirmLabel="Remove"
        pendingLabel="Removing..."
        pending={busy === "remove"}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void confirm()}
      />
    </Card>
  );
}
