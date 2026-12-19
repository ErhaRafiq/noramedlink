"use client";

import { useState } from "react";
import { Moon, Sun } from "lucide-react";

import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { GOALS } from "@/lib/cycle";
import type { CycleSettings, CycleSettingsInput } from "@/lib/types";
import { PeriodHistoryCard } from "./PeriodHistoryCard";
import { PrivacyCard } from "./PrivacyCard";
import { SetupCard } from "./SetupCard";

/** Everything that is not daily use: look, discreet mode, goal, usual lengths, past periods, privacy. */
export function MorePanel({
  settings,
  busy,
  version,
  dark,
  onDark,
  onSave,
  onAdd,
  onChange,
  onRemove,
  onDeleteAll,
}: {
  settings: CycleSettings;
  busy: string | null;
  version: number;
  dark: boolean;
  onDark: (value: boolean) => void;
  onSave: (input: CycleSettingsInput) => Promise<ActionResult>;
  onAdd: React.ComponentProps<typeof PeriodHistoryCard>["onAdd"];
  onChange: React.ComponentProps<typeof PeriodHistoryCard>["onChange"];
  onRemove: React.ComponentProps<typeof PeriodHistoryCard>["onRemove"];
  onDeleteAll: () => Promise<ActionResult>;
}) {
  const [error, setError] = useState("");
  const base = { usual_cycle_length: settings.usual_cycle_length, usual_period_length: settings.usual_period_length };

  async function save(extra: Partial<CycleSettingsInput>) {
    setError("");
    const result = await onSave({ ...base, ...extra });
    if (!result.ok) setError(result.message);
  }

  return (
    <div className="space-y-4">
      <section className="cy-card" aria-label="Look and privacy on screen">
        <h2 className="text-base font-extrabold">On this screen</h2>
        <div className="mt-3 space-y-3">
          <label className="flex items-start gap-3 rounded-2xl p-3" style={{ background: "var(--cy-blush)" }}>
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--cy-rose)]" checked={dark} onChange={(e) => onDark(e.target.checked)} />
            <span className="text-sm">
              <span className="flex items-center gap-1.5 font-extrabold">{dark ? <Moon className="h-4 w-4" aria-hidden /> : <Sun className="h-4 w-4" aria-hidden />} Dark mode for cycle tracking</span>
              <span className="block font-semibold text-ink-muted">Only changes this section, on this device.</span>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-2xl p-3" style={{ background: "var(--cy-blush)" }}>
            <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--cy-rose)]" checked={settings.discreet} disabled={busy !== null} onChange={(e) => void save({ discreet: e.target.checked })} />
            <span className="text-sm">
              <span className="block font-extrabold">Discreet mode</span>
              <span className="block font-semibold text-ink-muted">Hides the word &ldquo;period&rdquo; on your dashboard and in notifications, and shows a neutral &ldquo;Wellness log&rdquo; tile.</span>
            </span>
          </label>
          <fieldset>
            <legend className="text-sm font-extrabold">Your goal</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {GOALS.map((g) => (
                <button key={g.value} type="button" className="cy-chip" aria-pressed={settings.goal === g.value} disabled={busy !== null} onClick={() => void save({ goal: g.value })}>
                  {g.label}
                </button>
              ))}
            </div>
          </fieldset>
          {error ? <p role="alert" className="text-sm font-bold text-red-600">{error}</p> : null}
        </div>
      </section>
      <SetupCard initial={settings} busy={busy === "settings"} onSave={onSave} />
      <PeriodHistoryCard version={version} busy={busy === "period"} onAdd={onAdd} onChange={onChange} onRemove={onRemove} />
      <PrivacyCard settings={settings} busy={busy} onSave={onSave} onDeleteAll={onDeleteAll} />
    </div>
  );
}
