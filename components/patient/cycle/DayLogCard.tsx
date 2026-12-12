"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Save } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { TextAreaField, TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import type { ActionResult } from "@/hooks/cycle/use-cycle";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { FLOWS, MOODS, SYMPTOMS, prettyDate } from "@/lib/cycle";
import type { CycleDayLogInput } from "@/lib/types";

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/** The daily log for one day (the parent gives it `key={day}`, so each day starts fresh): flow, symptoms, mood, temperature and a short note. Saving an empty form clears the day. */
export function DayLogCard({ day, busy, onSave }: { day: string; busy: boolean; onSave: (day: string, input: CycleDayLogInput) => Promise<ActionResult> }) {
  const [loading, setLoading] = useState(true);
  const [flow, setFlow] = useState<string | null>(null);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [moods, setMoods] = useState<string[]>([]);
  const [temperature, setTemperature] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    let current = true;
    api
      .cycleLog(day)
      .then((log) => {
        if (!current) return;
        setFlow(log?.flow ?? null);
        setSymptoms(log?.symptoms ?? []);
        setMoods(log?.moods ?? []);
        setTemperature(log?.temperature_c != null ? String(log.temperature_c) : "");
        setNote(log?.note ?? "");
      })
      .catch((err: unknown) => {
        if (current) setMessage({ tone: "error", text: err instanceof Error ? err.message : "The log could not be loaded." });
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [day]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const temp = temperature.trim() === "" ? null : Number(temperature);
    if (temp !== null && (Number.isNaN(temp) || temp < 34 || temp > 42)) return setMessage({ tone: "error", text: "Temperature must be between 34 and 42 °C." });
    const result = await onSave(day, { flow, symptoms, moods, temperature_c: temp, note: note.trim() || null });
    setMessage(result.ok ? { tone: "success", text: "Saved." } : { tone: "error", text: result.message });
  }

  return (
    <Card>
      <CardHeader eyebrow="Daily log" title={prettyDate(day)} description="Only you can see what you log here." />
      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          <Choice legend="Flow" options={FLOWS} selected={flow ? [flow] : []} onToggle={(value) => setFlow(flow === value ? null : value)} />
          <Choice legend="Symptoms" options={SYMPTOMS} selected={symptoms} onToggle={(value) => setSymptoms(toggle(symptoms, value))} />
          <Choice legend="Mood" options={MOODS} selected={moods} onToggle={(value) => setMoods(toggle(moods, value))} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Temperature (°C, optional)" type="number" inputMode="decimal" step="0.1" min={34} max={42} value={temperature} onChange={(e) => setTemperature(e.target.value)} />
          </div>
          <TextAreaField label="Note (optional)" hint={`${note.length}/500`} maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          <Button type="submit" loading={busy} icon={<Save className="h-4 w-4" />}>
            {busy ? "Saving..." : "Save log"}
          </Button>
        </form>
      )}
    </Card>
  );
}

function Choice({ legend, options, selected, onToggle }: { legend: string; options: readonly { value: string; label: string }[]; selected: string[]; onToggle: (value: string) => void }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-700">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => {
          const on = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(option.value)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                on ? "border-brand-blue bg-blue-50 text-brand-blue" : "border-line bg-white text-slate-600 hover:border-line-strong",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
