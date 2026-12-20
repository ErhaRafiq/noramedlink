"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, Type } from "lucide-react";

import { cn } from "@/lib/cn";
import { FONT_IDS, FONT_KEY } from "@/lib/display-prefs";

/** Font styles. "default" pairs Poppins headings with Nunito text; the others change the whole page. */
export const FONT_STYLES = [
  { id: "default", label: "Default", sample: "Poppins headings, Nunito text" },
  { id: "rounded", label: "Rounded", sample: "Nunito everywhere" },
  { id: "serif", label: "Classic serif", sample: "Lora headings, Nunito text" },
  { id: "readable", label: "Easy to read", sample: "Atkinson Hyperlegible" },
  { id: "system", label: "Your device's font", sample: "System font" },
] as const;

const KNOWN: string[] = [...FONT_IDS];

function readStored(): string {
  try {
    const value = window.localStorage.getItem(FONT_KEY);
    return value && KNOWN.includes(value) ? value : "default";
  } catch {
    return "default";
  }
}

function apply(id: string) {
  if (id === "default") document.documentElement.removeAttribute("data-font");
  else document.documentElement.setAttribute("data-font", id);
  try {
    if (id === "default") window.localStorage.removeItem(FONT_KEY);
    else window.localStorage.setItem(FONT_KEY, id);
  } catch {
    /* not saved: it applies until the page is closed */
  }
}

/** A small button that opens a list of font styles. The choice is remembered on this device. */
export function FontPicker({ className, inverse = false, align = "right" }: { className?: string; inverse?: boolean; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("default");
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const timer = window.setTimeout(() => setCurrent(readStored()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onDown(event: MouseEvent) {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(id: string) {
    setCurrent(id);
    apply(id);
    setOpen(false);
  }

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-label="Font style"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "grid h-9 w-9 place-items-center rounded-full border transition-colors",
          inverse ? "border-white/15 text-slate-300 hover:text-white" : "border-line bg-white text-ink-muted hover:text-ink",
        )}
      >
        <Type className="h-4 w-4" aria-hidden />
      </button>
      {open ? (
        <div
          id={listId}
          role="group"
          aria-label="Font styles"
          className={cn("absolute z-50 mt-2 w-64 rounded-card border border-line bg-white p-1.5 text-ink shadow-card-hover", align === "right" ? "right-0" : "left-0")}
        >
          {FONT_STYLES.map((option) => {
            const active = current === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => choose(option.id)}
                className={cn("flex w-full items-start gap-2 rounded-control px-3 py-2 text-left text-sm transition-colors hover:bg-surface-soft", active && "bg-brand-blue-soft")}
              >
                <span className="mt-0.5 h-4 w-4 flex-shrink-0">{active ? <Check className="h-4 w-4 text-brand-blue" aria-hidden /> : null}</span>
                <span className="min-w-0">
                  <span className="block font-semibold">{option.label}</span>
                  <span className="block text-xs text-ink-muted">{option.sample}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
