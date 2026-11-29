"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/cn";

/** Page text size: three steps on the root font size, so everything set in rem scales together. */
export const TEXT_SIZES = [
  { id: "normal", label: "Default text size", short: "A", size: "100%" },
  { id: "large", label: "Larger text", short: "A", size: "112.5%" },
  { id: "larger", label: "Largest text", short: "A", size: "125%" },
] as const;

export const TEXT_SIZE_KEY = "nora-text-size";

function readStored(): string {
  try {
    return window.localStorage.getItem(TEXT_SIZE_KEY) ?? "100%";
  } catch {
    return "100%"; // storage blocked: the control still works for this visit
  }
}

/** Applies the saved size before the first paint (see app/layout.tsx), so the page does not jump. */
export const APPLY_TEXT_SIZE_SCRIPT = `try{var s=localStorage.getItem("${TEXT_SIZE_KEY}");if(s==="112.5%"||s==="125%")document.documentElement.style.fontSize=s}catch(e){}`;

/** Sets the root font size and remembers it on this device. */
function applyTextSize(size: string) {
  document.documentElement.style.fontSize = size === "100%" ? "" : size;
  try {
    window.localStorage.setItem(TEXT_SIZE_KEY, size);
  } catch {
    /* not saved: it applies until the page is closed */
  }
}

export function TextSizeControl({ className, inverse = false }: { className?: string; inverse?: boolean }) {
  const [size, setSize] = useState("100%");

  useEffect(() => {
    const timer = window.setTimeout(() => setSize(readStored()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  function choose(next: string) {
    setSize(next);
    applyTextSize(next);
  }

  return (
    <div role="group" aria-label="Text size" className={cn("inline-flex items-center rounded-control border p-0.5", inverse ? "border-white/15" : "border-line bg-white", className)}>
      {TEXT_SIZES.map((option, index) => {
        const active = size === option.size;
        return (
          <button
            key={option.id}
            type="button"
            aria-label={option.label}
            aria-pressed={active}
            onClick={() => choose(option.size)}
            className={cn(
              "grid h-7 w-7 place-items-center rounded-[8px] font-medium transition-colors duration-150",
              index === 0 ? "text-xs" : index === 1 ? "text-sm" : "text-base",
              active ? (inverse ? "bg-white/15 text-white" : "bg-surface-soft text-ink") : inverse ? "text-slate-300 hover:text-white" : "text-ink-muted hover:text-ink",
            )}
          >
            {option.short}
          </button>
        );
      })}
    </div>
  );
}
