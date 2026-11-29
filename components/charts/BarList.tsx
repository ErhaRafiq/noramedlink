import { cn } from "@/lib/cn";

/** A ranked list with thin bars: the quiet companion to a main chart. The top row takes the accent. */
export function BarList({
  rows,
  empty = "Nothing to show yet",
  className,
}: {
  rows: Array<{ label: string; value: number; note?: string }>;
  empty?: string;
  className?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-ink-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ol className={cn("space-y-3", className)}>
      {rows.map((row, index) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-ink">{row.label}</span>
            <span className="flex-shrink-0 font-mono text-xs tabular-nums text-ink-muted">
              {row.value.toLocaleString("en-US")}
              {row.note ? ` ${row.note}` : ""}
            </span>
          </div>
          <div className="mt-1.5 h-1 rounded-full bg-surface-soft" aria-hidden>
            <div
              className={cn("h-1 rounded-full", index === 0 ? "bg-brand-blue" : "bg-slate-400/70")}
              style={{ width: `${Math.max(2, (row.value / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
