import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";

/** A single number with a label, used in dashboard summary rows. */
export function StatCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  icon: LucideIcon;
}) {
  return (
    <article className="min-w-0 rounded-card border border-line bg-white p-5 shadow-card">
      <div className="flex items-center gap-3">
        <Icon className="h-4 w-4 flex-shrink-0 text-ink-muted" strokeWidth={1.5} aria-hidden />
        <p className="text-sm text-ink-muted">{label}</p>
      </div>
      <p className="mt-3 text-3xl font-medium tabular-nums text-ink">{value}</p>
      {detail ? <p className="mt-1 text-xs text-ink-muted">{detail}</p> : null}
    </article>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-card border border-line bg-white p-5 shadow-card">
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="mt-4 h-7 w-16" />
      <Skeleton className="mt-2 h-3 w-28" />
    </div>
  );
}
