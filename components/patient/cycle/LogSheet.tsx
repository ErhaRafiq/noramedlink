"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { api } from "@/lib/api";
import { DISCHARGE, ENERGY, FLOWS, LH_TEST, MOODS, SLEEP, SYMPTOMS, prettyDate } from "@/lib/cycle";
import type { CycleDayLog, CycleDayLogInput } from "@/lib/types";

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function logToInput(log: CycleDayLog | null): CycleDayLogInput {
  return {
    flow: log?.flow ?? null,
    symptoms: log?.symptoms ?? [],
    moods: log?.moods ?? [],
    temperature_c: log?.temperature_c ?? null,
    note: log?.note ?? null,
    discharge: log?.discharge ?? null,
    sex: log?.sex ?? null,
    sleep: log?.sleep ?? null,
    energy: log?.energy ?? null,
    lh_test: log?.lh_test ?? null,
  };
}

/** The daily log as a bottom sheet of bubble chips. Saving hands back what the day held before, so the page can offer Undo. */
export function LogSheet({
  day,
  busy,
  onClose,
  onSave,
}: {
  day: string | null;
  busy: boolean;
  onClose: () => void;
  onSave: (day: string, input: CycleDayLogInput, before: CycleDayLogInput) => Promise<ActionResult>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (day && !dialog.open) dialog.showModal();
    if (!day && dialog.open) dialog.close();
  }, [day]);

  return (
    <dialog
      ref={ref}
      className="cy-sheet"
      aria-label="Daily log"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) onClose();
      }}
    >
      {day ? <SheetBody key={day} day={day} busy={busy} onClose={onClose} onSave={onSave} /> : null}
    </dialog>
  );
}

function SheetBody({ day, busy, onClose, onSave }: { day: string; busy: boolean; onClose: () => void; onSave: Parameters<typeof LogSheet>[0]["onSave"] }) {
  const [loading, setLoading] = useState(true);
  const [before, setBefore] = useState<CycleDayLogInput>(logToInput(null));
  const [form, setForm] = useState<CycleDayLogInput>(logToInput(null));
  const [temperature, setTemperature] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    api
      .cycleLog(day)
      .then((log) => {
        if (!current) return;
        const input = logToInput(log);
        setBefore(input);
        setForm(input);
        setTemperature(input.temperature_c != null ? String(input.temperature_c) : "");
      })
      .catch((err: unknown) => {
        if (current) setError(err instanceof Error ? err.message : "The log could not be loaded.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [day]);

  const set = <K extends keyof CycleDayLogInput>(key: K, value: CycleDayLogInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    const temp = temperature.trim() === "" ? null : Number(temperature);
    if (temp !== null && (Number.isNaN(temp) || temp < 34 || temp > 42)) return setError("Temperature must be between 34 and 42 °C.");
    setError("");
    const result = await onSave(day, { ...form, temperature_c: temp, note: form.note?.trim() || null }, before);
    if (!result.ok) setError(result.message);
    else onClose();
  }

  return (
    <div className="max-h-[92vh] overflow-y-auto p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold">{prettyDate(day)}</h2>
          <p className="text-sm font-semibold text-ink-muted">Only you can see this.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="cy-btn-soft !min-h-[40px] !px-3" disabled={busy}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {loading ? (
        <Skeleton className="mt-4 h-64 w-full" />
      ) : (
        <div className="mt-4 space-y-5">
          <Chips legend="Flow" options={FLOWS} selected={form.flow ? [form.flow] : []} onToggle={(v) => set("flow", form.flow === v ? null : v)} />
          <Chips legend="Mood" options={MOODS} selected={form.moods} onToggle={(v) => set("moods", toggle(form.moods, v))} />
          <Chips legend="Symptoms" options={SYMPTOMS} selected={form.symptoms} onToggle={(v) => set("symptoms", toggle(form.symptoms, v))} />
          <Chips legend="Discharge" options={DISCHARGE} selected={form.discharge ? [form.discharge] : []} onToggle={(v) => set("discharge", form.discharge === v ? null : v)} />
          <Chips legend="Intimacy" options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} selected={form.sex === null ? [] : [form.sex ? "yes" : "no"]} onToggle={(v) => set("sex", form.sex === (v === "yes") ? null : v === "yes")} />
          <Chips legend="Sleep" options={SLEEP} selected={form.sleep ? [form.sleep] : []} onToggle={(v) => set("sleep", form.sleep === v ? null : v)} />
          <Chips legend="Energy" options={ENERGY} selected={form.energy ? [form.energy] : []} onToggle={(v) => set("energy", form.energy === v ? null : v)} />
          <Chips legend="Ovulation (LH) test" options={LH_TEST} selected={form.lh_test ? [form.lh_test] : []} onToggle={(v) => set("lh_test", form.lh_test === v ? null : v)} />
          <label className="block">
            <span className="text-sm font-extrabold">Basal body temperature (°C, optional)</span>
            <input type="number" inputMode="decimal" step="0.01" min={34} max={42} value={temperature} onChange={(e) => setTemperature(e.target.value)} className="form-field mt-2" />
          </label>
          <label className="block">
            <span className="text-sm font-extrabold">Note (optional)</span>
            <textarea rows={3} maxLength={500} value={form.note ?? ""} onChange={(e) => set("note", e.target.value)} className="form-field mt-2" />
          </label>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <button type="button" className="cy-btn w-full" disabled={busy} onClick={() => void save()}>
            {busy ? "Saving..." : "Save log"}
          </button>
        </div>
      )}
    </div>
  );
}

function Chips({ legend, options, selected, onToggle }: { legend: string; options: readonly { value: string; label: string }[]; selected: string[]; onToggle: (value: string) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-extrabold">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <button key={option.value} type="button" className="cy-chip" aria-pressed={selected.includes(option.value)} onClick={() => onToggle(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
