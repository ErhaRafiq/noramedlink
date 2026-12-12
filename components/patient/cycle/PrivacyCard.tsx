"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import type { CycleSettings, CycleSettingsInput } from "@/lib/types";

/** Who can see this: nobody but you, unless you share a short summary. And erase everything. */
export function PrivacyCard({
  settings,
  busy,
  onSave,
  onDeleteAll,
}: {
  settings: CycleSettings;
  busy: string | null;
  onSave: (input: CycleSettingsInput) => Promise<ActionResult>;
  onDeleteAll: () => Promise<ActionResult>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function toggle(next: boolean) {
    setError("");
    const result = await onSave({
      usual_cycle_length: settings.usual_cycle_length,
      usual_period_length: settings.usual_period_length,
      share_with_doctors: next,
    });
    if (!result.ok) setError(result.message);
  }

  return (
    <Card>
      <CardHeader eyebrow="Privacy" title="Who can see this" />
      <p className="text-sm leading-6 text-ink-muted">
        Only you. Your cycle data is never sent to an AI service or any outside service, and it is not shown to administrators.
      </p>
      <label className="mt-4 flex items-start gap-3 rounded-control border border-line p-4">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 rounded border-slate-300 accent-brand-blue"
          checked={settings.share_with_doctors}
          disabled={busy !== null}
          onChange={(event) => void toggle(event.target.checked)}
        />
        <span className="text-sm">
          <span className="font-semibold text-ink">Share a summary with doctors I give access to</span>
          <span className="mt-0.5 block leading-6 text-ink-muted">
            A doctor with your one-time access code would see only your last period, averages, regularity and any warnings. Never your daily logs, symptoms, mood or notes. Every view is recorded in your access history. Off by default.
          </span>
        </span>
      </label>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
      <div className="mt-5 border-t border-line pt-5">
        <Button variant="danger" onClick={() => setConfirming(true)} disabled={busy !== null} icon={<Trash2 className="h-4 w-4" />}>
          Delete all cycle data
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title="Delete all cycle data?"
        description="This erases your settings, every period and every daily log at once. It cannot be undone."
        confirmLabel="Delete everything"
        pendingLabel="Deleting..."
        pending={busy === "delete"}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void onDeleteAll().then(() => setConfirming(false))}
      />
    </Card>
  );
}
