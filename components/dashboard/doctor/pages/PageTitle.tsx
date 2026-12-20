import type { ReactNode } from "react";

/** The heading of a doctor page: a small label, the title and an optional line or action. */
export function PageTitle({ eyebrow, title, text, aside }: { eyebrow: string; title: string; text?: string; aside?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="section-eyebrow">{eyebrow}</p>
        <h1 className="mt-2 break-words text-3xl font-medium text-ink">{title}</h1>
        {text ? <p className="mt-1 text-sm text-ink-muted">{text}</p> : null}
      </div>
      {aside}
    </header>
  );
}
