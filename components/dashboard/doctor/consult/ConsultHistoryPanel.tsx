import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import type { ConsultHistory, ConsultItem } from "@/lib/types";

function List({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h4>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink">
          {items.map((item, index) => (
            <li key={`${item}-${index}`} className="break-words">
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const nameOf = (item: ConsultItem) => item.name ?? item.test ?? item.text ?? "Unnamed entry";

/** What the record already holds, with its gaps. Missing or old items are listed, never assumed normal. */
export function ConsultHistoryPanel({ data, error, onRetry }: { data: ConsultHistory | null; error: string | null; onRetry: () => void }) {
  if (error) {
    return (
      <Alert tone="error">
        {error}{" "}
        <button type="button" className="font-semibold underline" onClick={onRetry}>
          Try again
        </button>
      </Alert>
    );
  }
  if (!data) return <Skeleton className="h-40 w-full" />;
  const h = data.history;
  return (
    <div className="space-y-4">
      {h.gaps.length > 0 ? (
        <Alert tone="warning">
          <p className="font-semibold">Missing or old information (not assumed normal)</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {h.gaps.map((gap) => (
              <li key={gap.code}>{gap.text}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <List title="Diagnoses and conditions" items={h.diagnoses.map((d) => `${nameOf(d)}${d.since ? ` (since ${d.since})` : ""}`)} empty="None recorded." />
        <List title="Current medicines" items={h.medicines.active.map(nameOf)} empty="None recorded." />
        <List title="Stopped medicines" items={h.medicines.discontinued.map((m) => `${nameOf(m)}${m.status ? ` (${m.status})` : ""}`)} empty="None recorded." />
        <List title="Allergies" items={h.allergies.map(nameOf)} empty={h.allergy_status === "not_recorded" ? "Not recorded: ask the patient." : "None recorded."} />
        <List
          title="Latest lab results"
          items={h.labs.slice(0, 8).map((l) => `${nameOf(l)}: ${l.value ?? "-"} ${l.unit ?? ""}${l.date ? `, ${l.date}` : ""}${l.outdated ? " (old)" : ""}`.trim())}
          empty="No results on file."
        />
        <List title="Earlier notes" items={h.notes.slice(0, 5).map((n) => `${nameOf(n)}${n.date ? `, ${n.date}` : ""}`)} empty="None." />
      </div>
      <p className="text-xs text-ink-muted">{data.note}</p>
    </div>
  );
}
