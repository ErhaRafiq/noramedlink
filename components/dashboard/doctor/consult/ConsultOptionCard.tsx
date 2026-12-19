"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextAreaField } from "@/components/ui/field";
import { CLEAR_STATUS, safetyTone } from "@/lib/consult";
import type { ConsultOption, ConsultRun } from "@/lib/types";

const MIN_REASON = 20;

function Sources({ option }: { option: ConsultOption }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-medium text-brand-blue">Sources and ranking factors</summary>
      <ul className="mt-2 space-y-2">
        {option.sources.map((s, i) => (
          <li key={i} className="rounded-control bg-surface-soft p-3 text-xs text-ink">
            <p className="font-semibold">
              {s.organisation}: {s.title}
            </p>
            <p>
              {s.reference}, {s.date}
            </p>
            {s.quote ? <p className="mt-1 italic">“{s.quote}”</p> : null}
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-brand-blue underline">
                {s.url}
              </a>
            ) : null}
            <p className="mt-1 text-ink-muted">{s.review_status}</p>
          </li>
        ))}
      </ul>
      {option.ranking ? (
        <table className="mt-3 w-full text-left text-xs">
          <thead>
            <tr className="text-ink-muted">
              <th className="py-1 pr-2 font-medium">Factor</th>
              <th className="py-1 pr-2 font-medium">Value</th>
              <th className="py-1 pr-2 font-medium">Weight</th>
              <th className="py-1 font-medium">Why</th>
            </tr>
          </thead>
          <tbody>
            {option.ranking.factors.map((f) => (
              <tr key={f.factor} className="border-t border-line align-top">
                <td className="py-1 pr-2">{f.factor.replace("_", " ")}</td>
                <td className="py-1 pr-2">{f.value}</td>
                <td className="py-1 pr-2">{f.weight}</td>
                <td className="py-1 break-words">{f.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </details>
  );
}

/** One medicine option: why it fits, its safety status, DRAP line, the checks to confirm and the doctor's decision. */
export function ConsultOptionCard({ option, run, busy, onDecide }: {
  option: ConsultOption;
  run: ConsultRun;
  busy: string | null;
  onDecide: (body: { group: string; decision: "select" | "reject"; reason?: string; confirmed: string[] }) => Promise<boolean>;
}) {
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const decision = run.decisions.find((d) => d.group === option.group);
  const safety = option.safety;
  const checks = option.doctor_confirms ?? [];
  const blocked = option.eligibility !== "eligible" || safety?.blocked === true;
  const needsReason = safety !== undefined && safety.status !== CLEAR_STATUS;
  const ready = checks.every((c) => confirmed.includes(c)) && (!needsReason || reason.trim().length >= MIN_REASON);

  return (
    <li className="rounded-control border border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        {option.ranking?.rank ? <Badge tone="neutral">#{option.ranking.rank}</Badge> : null}
        <h4 className="min-w-0 break-words text-sm font-semibold text-ink">{option.name}</h4>
        {option.tier ? <Badge tone="info">{option.tier}</Badge> : null}
        {safety ? <Badge tone={safetyTone(safety.status)}>{safety.label}</Badge> : null}
      </div>
      {option.why && option.why.length > 0 ? <p className="mt-2 text-xs text-ink-muted">Fits because: {option.why.join("; ")}</p> : null}
      {option.reasons && option.reasons.length > 0 ? <p className="mt-2 text-xs text-ink-muted">Not offered because: {option.reasons.join("; ")}</p> : null}
      {option.missing && option.missing.length > 0 ? <p className="mt-2 text-xs text-amber-700">Missing: {option.missing.join("; ")}</p> : null}
      {safety?.alerts.map((a) => (
        <Alert key={a.rule_id + a.component} tone={a.severity === "contraindicated" ? "error" : "warning"} className="mt-2">
          <strong>{a.title}</strong>: {a.effect} {a.management}
        </Alert>
      ))}
      {safety && safety.missing.length > 0 ? <p className="mt-2 text-xs text-amber-700">Not checked, information missing: {safety.missing.join("; ")}</p> : null}
      {option.drap ? (
        <p className="mt-2 text-xs text-ink-muted">
          {option.drap.status === "verified"
            ? option.drap.products.map((p) => `${p.brand} ${p.strength} ${p.form}, DRAP reg. ${p.drap_registration_no} (verified ${p.verified_date})`).join("; ")
            : option.drap.text}
          {option.drap.status !== "not_applicable" ? <span className="block">{option.drap.disclaimer}</span> : null}
        </p>
      ) : null}
      <Sources option={option} />
      {decision ? (
        <Alert tone={decision.decision === "select" ? "success" : "info"} className="mt-3">
          {decision.decision === "select" ? "You selected this option for consideration. No prescription was created." : "You rejected this option."}
          {decision.reason ? ` Reason: ${decision.reason}` : ""}
        </Alert>
      ) : blocked ? (
        <p className="mt-3 text-xs font-medium text-rose-700">This option cannot be selected{safety?.blocked ? " (contraindication detected)" : ""}.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {checks.length > 0 ? (
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold text-ink">Confirm each check before selecting</legend>
              {checks.map((c) => (
                <label key={c} className="flex items-start gap-2 text-sm text-ink">
                  <input type="checkbox" className="mt-1" checked={confirmed.includes(c)} onChange={(e) => setConfirmed((all) => (e.target.checked ? [...all, c] : all.filter((x) => x !== c)))} />
                  <span className="min-w-0 break-words">{c}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <TextAreaField label={needsReason ? `Your reason (at least ${MIN_REASON} characters, required for this status)` : "Your reason (optional)"} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" loading={busy === `opt-${option.group}`} disabled={!ready || busy !== null} onClick={() => void onDecide({ group: option.group, decision: "select", reason: reason.trim() || undefined, confirmed })}>
              Select for consideration
            </Button>
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void onDecide({ group: option.group, decision: "reject", reason: reason.trim() || undefined, confirmed: [] })}>
              Reject
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
