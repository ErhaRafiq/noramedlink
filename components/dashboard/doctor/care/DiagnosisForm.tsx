"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api, ApiError } from "@/lib/api";
import type { DiagnosisInput, DoctorDiagnosis, IcdCode, Prescription, RichDoc, Severity } from "@/lib/types";

const RichEditor = dynamic(() => import("@/components/care/RichEditor").then((m) => m.RichEditor), {
  ssr: false,
  loading: () => <Skeleton className="h-44 w-full" />,
});

const EMPTY: RichDoc = { type: "doc", content: [] };

/** The write / edit form. Saving a published diagnosis adds a version; the earlier ones stay readable. */
export function DiagnosisForm({
  patientId,
  doctorId,
  existing,
  onDone,
  onCancel,
}: {
  patientId: number;
  doctorId: number;
  existing: DoctorDiagnosis | null;
  onDone: (saved: DoctorDiagnosis) => void;
  onCancel: () => void;
}) {
  const current = existing?.current;
  const [title, setTitle] = useState(current?.title ?? "");
  const [code, setCode] = useState(current?.icd_code ?? "");
  const [severity, setSeverity] = useState<Severity>(current?.severity ?? "mild");
  const [summary, setSummary] = useState(current?.patient_summary ?? "");
  const [notes, setNotes] = useState<RichDoc>(current?.notes_doc ?? EMPTY);
  const [symptoms, setSymptoms] = useState((current?.symptoms ?? []).join(", "));
  const [advice, setAdvice] = useState(current?.advice ?? "");
  const [followUp, setFollowUp] = useState(current?.follow_up_date ?? "");
  const [medicineIds, setMedicineIds] = useState<number[]>(current?.prescription_ids ?? []);
  const [changeNote, setChangeNote] = useState("");
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<IcdCode[]>([]);
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = useDebouncedValue(search.trim(), 300);
  const isDraft = !existing || existing.status === "draft";
  const shownMatches = query.length >= 3 ? matches : [];

  useEffect(() => {
    let live = true;
    api
      .prescriptions(patientId)
      .then((page) => live && setPrescriptions(page.items.filter((p) => p.status === "confirmed" && p.doctor_id === doctorId)))
      .catch(() => live && setPrescriptions([]));
    return () => {
      live = false;
    };
  }, [patientId, doctorId]);

  useEffect(() => {
    if (query.length < 3) return;
    const controller = new AbortController();
    api
      .searchIcd10(query, controller.signal)
      .then((result) => setMatches(result.items))
      .catch(() => setMatches([]));
    return () => controller.abort();
  }, [query]);

  async function save(publish: boolean) {
    setError(null);
    if (title.trim().length < 2 || summary.trim().length < 3) {
      setError("Add a title and a plain-language summary for the patient.");
      return;
    }
    const input: DiagnosisInput = {
      title: title.trim(),
      icd_code: code.trim() || null,
      severity,
      patient_summary: summary.trim(),
      notes_doc: notes,
      symptoms: symptoms.split(",").map((s) => s.trim()).filter(Boolean),
      advice: advice.trim() || null,
      follow_up_date: followUp || null,
      prescription_ids: medicineIds,
      change_note: existing && !isDraft ? changeNote.trim() || null : null,
      publish,
    };
    setBusy(publish ? "publish" : "draft");
    try {
      const saved = existing ? await api.editDiagnosis(patientId, existing.id, input) : await api.writeDiagnosis(patientId, input);
      onDone(saved);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "We could not save this diagnosis. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
    >
      {error ? <Alert tone="error">{error}</Alert> : null}
      <TextField label="Condition or title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      <div>
        <TextField
          label="ICD-10 code (optional)"
          hint="Search by words, then pick a code. Official ICD-10-CM table; you decide the diagnosis."
          value={search || code}
          onChange={(e) => {
            setSearch(e.target.value);
            setCode("");
          }}
          placeholder="For example: sore throat"
        />
        {shownMatches.length > 0 ? (
          <ul className="mt-2 max-h-48 divide-y divide-line overflow-auto rounded-control border border-line bg-white text-sm" aria-label="Matching codes">
            {shownMatches.map((m) => (
              <li key={m.code}>
                <button
                  type="button"
                  className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-soft"
                  onClick={() => {
                    setCode(m.code);
                    setSearch("");
                    setMatches([]);
                    if (!title.trim()) setTitle(m.description);
                  }}
                >
                  <span className="font-mono text-xs font-semibold">{m.code}</span>
                  <span className="min-w-0 flex-1 break-words">{m.description}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {code ? <p className="mt-1.5 text-xs text-ink-muted">Chosen code: <strong>{code}</strong></p> : null}
      </div>
      <SelectField label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
        <option value="mild">Mild</option>
        <option value="moderate">Moderate</option>
        <option value="severe">Severe</option>
      </SelectField>
      <TextAreaField
        label="What this means for you (written for the patient)"
        hint="Plain words, a few sentences. This is shown at the top of the patient's card."
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        rows={3}
        maxLength={2000}
        required
      />
      <RichEditor label="Detailed notes" value={notes} onChange={setNotes} />
      <TextField label="Symptoms" hint="Separate with commas." value={symptoms} onChange={(e) => setSymptoms(e.target.value)} />
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Prescribed medicines</legend>
        {prescriptions.length === 0 ? (
          <p className="mt-1.5 text-xs text-ink-muted">
            No confirmed prescription of yours for this patient yet. Write one on the Medicines tab first, so it goes through the safety check; then link it here.
          </p>
        ) : (
          <div className="mt-1.5 space-y-2">
            {prescriptions.map((p) => (
              <label key={p.id} className="flex min-h-[44px] items-start gap-3 rounded-control border border-line p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  checked={medicineIds.includes(p.id)}
                  onChange={(e) => setMedicineIds((ids) => (e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id)))}
                />
                <span className="min-w-0 break-words">
                  {p.items.map((i) => i.medicine).join(", ") || "Prescription"} <span className="text-ink-muted">({new Date(p.created_at).toLocaleDateString()})</span>
                </span>
              </label>
            ))}
            <p className="text-xs text-ink-muted">The patient can add these to their own reminders, after they confirm.</p>
          </div>
        )}
      </fieldset>
      <TextAreaField label="Lifestyle advice" value={advice} onChange={(e) => setAdvice(e.target.value)} rows={3} maxLength={4000} />
      <TextField label="Follow-up date (optional)" type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
      {existing && !isDraft ? (
        <TextField label="What changed (optional)" hint="Kept in the version history." value={changeNote} onChange={(e) => setChangeNote(e.target.value)} maxLength={300} />
      ) : null}
      <p className="text-xs text-ink-muted">Written by you. The patient sees this under My diagnoses once it is published. It is not generated by an AI.</p>
      <div className="flex flex-wrap gap-2">
        {isDraft ? (
          <>
            <Button type="submit" variant="secondary" loading={busy === "draft"} disabled={busy !== null}>
              {busy === "draft" ? "Saving..." : "Save as draft"}
            </Button>
            <Button type="button" loading={busy === "publish"} disabled={busy !== null} onClick={() => void save(true)}>
              {busy === "publish" ? "Publishing..." : "Publish to patient"}
            </Button>
          </>
        ) : (
          <Button type="submit" loading={busy === "draft"} disabled={busy !== null}>
            {busy === "draft" ? "Saving..." : "Save new version"}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy !== null}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
