import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/cn";

/** Honest "nothing here yet" message. Never fill an empty list with sample data instead. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center rounded-card border border-dashed border-line bg-white px-6 py-10 text-center", className)}>
      {Icon ? (
        <span className="mb-4 grid h-14 w-14 place-items-center rounded-card bg-brand-blue-soft text-brand-blue">
          <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden />
        </span>
      ) : null}
      <p className="text-base font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-sm leading-6 text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
