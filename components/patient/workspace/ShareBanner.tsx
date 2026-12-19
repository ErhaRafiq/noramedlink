"use client";

import { KeyRound } from "lucide-react";

/** Overview banner that leads to the one-time doctor access code (the code itself is made in Doctor access). */
export function ShareBanner({ onGenerate }: { onGenerate: () => void }) {
  return (
    <section
      aria-label="Share your records with a doctor"
      className="flex flex-col gap-4 rounded-card p-6 text-white shadow-card sm:flex-row sm:items-center sm:justify-between"
      style={{ background: "linear-gradient(135deg, var(--accent), var(--accent-end))" }}
    >
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-control bg-white/20">
          <KeyRound className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold">Share your records with a doctor</h2>
          <p className="mt-0.5 text-sm text-indigo-50">A one-time code lets a doctor see your file for one consultation only.</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onGenerate}
        className="inline-flex min-h-[44px] flex-shrink-0 items-center justify-center rounded-control bg-white px-5 text-sm font-semibold text-brand-blue transition-colors hover:bg-brand-blue-soft"
      >
        Generate code
      </button>
    </section>
  );
}
