"use client";

import { motion } from "framer-motion";
import { Check, Clock, Pill, SkipForward } from "lucide-react";
import { useState } from "react";

import { Confetti, PopBurst } from "@/components/fun/PopBurst";
import { Button } from "@/components/ui/button";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { cn } from "@/lib/cn";
import type { MedicineReminder } from "@/lib/types";
import { formatTime } from "../workspace/helpers";
import { isDone, isLate, medicineHue } from "./periods";

const SNOOZE_MS = 10 * 60 * 1000;

/** One dose: a pill in the medicine's colour, its dose and time, a big Taken button, and quieter Snooze and Skip. */
export function DoseCard({
  reminder,
  now,
  isNext,
  snoozedUntil,
  onTaken,
  onSkip,
  onSnooze,
}: {
  reminder: MedicineReminder;
  now: number;
  isNext: boolean;
  snoozedUntil: number | null;
  onTaken: (id: number) => Promise<void>;
  onSkip: (id: number) => Promise<void>;
  onSnooze: (id: number, until: number) => void;
}) {
  const reduced = usePrefersReducedMotion();
  const [celebrating, setCelebrating] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = reminder.medication?.medicine_name ?? "Medicine";
  const dose = reminder.medication?.dosage;
  const hue = medicineHue(name);
  const done = isDone(reminder);
  const snoozed = snoozedUntil !== null && snoozedUntil > now && !done;
  const late = isLate(reminder, now) && !snoozed;

  async function taken() {
    setBusy(true);
    setCelebrating(true);
    if (!reduced) await new Promise((resolve) => setTimeout(resolve, 450)); // let the pop play before the card slides to Done
    try {
      await onTaken(reminder.id);
    } finally {
      setCelebrating(false);
      setBusy(false);
    }
  }

  return (
    <motion.li
      layout={!reduced}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, x: 48, transition: { duration: 0.3 } }}
      transition={{ duration: reduced ? 0 : 0.25 }}
      className={cn(
        "relative rounded-card border p-4",
        done ? "border-line bg-surface-soft/60" : late ? "border-amber-200 bg-amber-50/70" : "border-line bg-white shadow-card",
        isNext && !late && !done && !snoozed && "fx-pulse border-[color:var(--neon-cyan)]",
      )}
    >
      {celebrating ? (
        <>
          <Confetti />
          <PopBurst word="POP!" />
        </>
      ) : null}
      <div className="flex items-center gap-3">
        <span
          className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full"
          style={{ background: `hsl(${hue} 80% 92%)`, color: `hsl(${hue} 65% 38%)` }}
        >
          {celebrating || reminder.status === "TAKEN" ? <Check className="fx-bounce-in h-5 w-5" aria-hidden /> : <Pill className="h-5 w-5" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-base font-semibold", done ? "text-ink-muted line-through decoration-1" : "text-ink")}>{name}</p>
          <p className="truncate text-sm text-ink-muted">
            {[dose, formatTime(reminder.reminder_time)].filter(Boolean).join(" · ")}
          </p>
        </div>
        {done ? (
          <span className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-ink-muted">{reminder.status === "TAKEN" ? "Taken" : "Skipped"}</span>
        ) : late ? (
          <span className="rounded-full border border-amber-200 bg-white px-3 py-1 text-xs font-semibold text-amber-800">Running late</span>
        ) : null}
      </div>
      {snoozed ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted" role="status">
          <Clock className="h-3.5 w-3.5" aria-hidden /> Snoozed here until {new Date(snoozedUntil).toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit" })}. This is a reminder on this page only.
        </p>
      ) : null}
      {!done ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button data-neon="lime" size="lg" className="min-w-[140px] flex-1 sm:flex-none" icon={<Check className="h-5 w-5" />} disabled={busy} onClick={() => void taken()} aria-label={`Mark ${name} as taken`}>
            Taken
          </Button>
          <Button variant="secondary" size="sm" icon={<Clock className="h-4 w-4" />} disabled={busy} onClick={() => onSnooze(reminder.id, Date.now() + SNOOZE_MS)} aria-label={`Snooze ${name} for 10 minutes`}>
            Snooze 10 min
          </Button>
          <Button variant="ghost" size="sm" icon={<SkipForward className="h-4 w-4" />} disabled={busy} onClick={() => void onSkip(reminder.id)} aria-label={`Skip ${name}`}>
            Skip
          </Button>
        </div>
      ) : null}
    </motion.li>
  );
}
