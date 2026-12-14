"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ActionResult } from "@/hooks/vitals/use-vitals";
import type { VitalsSettings } from "@/lib/types";

const REMINDERS: Array<{ key: "remind_bp" | "remind_sugar" | "remind_weight"; label: string }> = [
  { key: "remind_bp", label: "Blood pressure" },
  { key: "remind_sugar", label: "Blood sugar" },
  { key: "remind_weight", label: "Weight" },
];

/** Who can see this, which reminders you want, and erasing the blood pressure and sugar data. */
export function PrivacyCard({ settings, busy, onSave, onDeleteAll }: { settings: VitalsSettings; busy: string | null; onSave: (input: VitalsSettings) => Promise<ActionResult>; onDeleteAll: () => Promise<ActionResult> }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function change(next: Partial<VitalsSettings>) {
    setError("");
    const result = await onSave({ ...settings, ...next });
    if (!result.ok) setError(result.message);
  }

  return (
    <Card>
      <CardHeader eyebrow="Privacy" title="Who can see this, and reminders" />
      <p className="text-sm leading-6 text-ink-muted">
        Your readings are never sent to an AI service or any outside service, and administrators cannot open them.
      </p>
      <label className="mt-4 flex items-start gap-3 rounded-control border border-line p-4">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 rounded border-slate-300 accent-brand-blue"
          checked={settings.share_with_doctors}
          disabled={busy !== null}
          onChange={(event) => void change({ share_with_doctors: event.target.checked })}
        />
        <span className="text-sm">
          <span className="font-semibold text-ink">Let doctors I give access to see my blood pressure and sugar summary</span>
          <span className="mt-0.5 block leading-6 text-ink-muted">
            A doctor with your one-time access code sees your latest readings, 30-day averages and any warnings, never your notes. Every view is recorded in your access history. Turn this off and they see nothing.
          </span>
        </span>
      </label>
      <fieldset className="mt-4 rounded-control border border-line p-4">
        <legend className="px-1 text-sm font-semibold text-ink">Daily reminder at 9:00 am</legend>
        <p className="text-sm text-ink-muted">You get one notification a day if a chosen tracker has no reading yet. It only says &quot;You have a health tracking update.&quot;</p>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {REMINDERS.map((item) => (
            <label key={item.key} className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 accent-brand-blue"
                checked={settings[item.key]}
                disabled={busy !== null}
                onChange={(event) => void change({ [item.key]: event.target.checked })}
              />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}
      <div className="mt-5 border-t border-line pt-5">
        <Button variant="danger" onClick={() => setConfirming(true)} disabled={busy !== null} icon={<Trash2 className="h-4 w-4" />}>
          Delete all blood pressure and sugar data
        </Button>
        <p className="mt-2 text-xs text-ink-muted">Your weight and height stay: they are part of your health record, which you manage under &quot;Weight and height&quot;.</p>
      </div>
      <ConfirmDialog
        open={confirming}
        title="Delete all blood pressure and sugar data?"
        description="This erases every reading, including older ones typed as text, and your tracker settings. It cannot be undone."
        confirmLabel="Delete everything"
        pendingLabel="Deleting..."
        pending={busy === "delete"}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void onDeleteAll().then(() => setConfirming(false))}
      />
    </Card>
  );
}
