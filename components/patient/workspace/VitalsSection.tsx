"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Activity, Loader2, Plus } from "lucide-react";

import { TrendChart } from "@/components/charts/TrendChart";
import { api } from "@/lib/api";
import type { PatientVitals } from "@/lib/types";
import { useAsyncAction } from "@/hooks/use-async-action";
import type { Notify } from "@/hooks/use-toast";
import { formatDateTime } from "./helpers";
import { DashCard } from "./ui";

/** "120/80 mmHg" -> [120, 80]; anything else -> null. */
function parsePressure(text: string): [number, number] | null {
  const m = /(\d{2,3})\s*\/\s*(\d{2,3})/.exec(text);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function parseSugar(text: string): number | null {
  const m = /(\d{2,3}(?:\.\d+)?)/.exec(text);
  return m ? Number(m[1]) : null;
}

/** The simple BP + sugar log: an entry form and the latest readings. */
export function VitalsSection({
  history,
  notify,
  onSaved,
}: {
  history: PatientVitals[];
  notify: Notify;
  onSaved: () => Promise<void>;
}) {
  // Oldest first, so the line reads left to right.
  const trend = [...history]
    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
    .slice(-30)
    .map((v) => {
      const bp = parsePressure(v.blood_pressure);
      return {
        label: new Date(v.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        systolic: bp?.[0] ?? null,
        diastolic: bp?.[1] ?? null,
        sugar: parseSugar(v.sugar_level),
      };
    });
  const [form, setForm] = useState({ bloodPressure: "", sugarLevel: "" });

  const save = useAsyncAction(
    useCallback(
      async (bloodPressure: string, sugarLevel: string) => {
        try {
          await api.addBasicVitals({ blood_pressure: bloodPressure, sugar_level: sugarLevel });
          notify("success", "Vitals saved.");
          setForm({ bloodPressure: "", sugarLevel: "" });
          await onSaved();
        } catch (err) {
          notify("error", err instanceof Error ? err.message : "Unable to save vitals.");
        }
      },
      [notify, onSaved],
    ),
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const bloodPressure = form.bloodPressure.trim();
    const sugarLevel = form.sugarLevel.trim();
    if (!bloodPressure || !sugarLevel) {
      notify("error", "Enter both blood pressure and sugar level.");
      return;
    }
    void save.run(bloodPressure, sugarLevel);
  }

  return (
    <section id="vitals" className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      {trend.length >= 2 ? (
        <DashCard className="xl:col-span-2">
          <h2 className="text-[17px] font-semibold text-ink">Blood pressure trend</h2>
          <p className="mb-4 mt-0.5 text-sm text-ink-muted">Your last {trend.length} readings, in mmHg. Sugar level is below.</p>
          <TrendChart
            rows={trend}
            series={[
              { key: "systolic", label: "Upper (systolic)", lead: true },
              { key: "diastolic", label: "Lower (diastolic)" },
            ]}
            description={`Blood pressure over your last ${trend.length} readings`}
          />
          <h3 className="mt-6 text-sm font-medium text-ink">Sugar level, mg/dL</h3>
          <TrendChart rows={trend} series={[{ key: "sugar", label: "Sugar level", lead: true }]} height={160} description="Sugar level over the same readings" />
        </DashCard>
      ) : null}
      <DashCard>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[17px] font-semibold text-ink">Add Vitals</h2>
          <Activity className="h-5 w-5 text-ink-muted" />
        </div>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="vitals-bp" className="text-sm font-semibold text-ink">Blood pressure</label>
            <input
              id="vitals-bp"
              value={form.bloodPressure}
              onChange={(e) => setForm((c) => ({ ...c, bloodPressure: e.target.value }))}
              className="form-field mt-1"
              placeholder="120/80 mmHg"
            />
          </div>
          <div>
            <label htmlFor="vitals-sugar" className="text-sm font-semibold text-ink">Sugar level</label>
            <input
              id="vitals-sugar"
              value={form.sugarLevel}
              onChange={(e) => setForm((c) => ({ ...c, sugarLevel: e.target.value }))}
              className="form-field mt-1"
              placeholder="110 mg/dL"
            />
          </div>
          <button type="submit" className="primary-button w-full sm:col-span-2" disabled={save.pending}>
            {save.pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {save.pending ? "Saving..." : "Save Vitals"}
          </button>
        </form>
      </DashCard>
      <DashCard>
        <h2 className="text-[17px] font-semibold text-ink">Vitals History</h2>
        <p className="text-sm text-ink-muted mt-0.5 mb-3">
          Your latest readings. Your doctor sees them during an unlocked consultation.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-line-divider text-xs font-semibold uppercase tracking-wide text-ink-muted">
                <th className="py-3 pr-4">Date</th>
                <th className="py-3 pr-4">Blood pressure</th>
                <th className="py-3">Sugar level</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-3 text-sm text-slate-500">No vitals recorded yet.</td>
                </tr>
              ) : (
                history.map((v) => (
                  <tr key={v.id} className="border-b border-line-divider last:border-0">
                    <td className="py-3 pr-4 text-sm text-ink-muted tabular-nums">{formatDateTime(v.created_at)}</td>
                    <td className="py-3 pr-4 font-semibold text-ink">{v.blood_pressure}</td>
                    <td className="py-3 font-semibold text-ink">{v.sugar_level}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DashCard>
    </section>
  );
}
