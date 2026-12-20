"use client";

import { AnimatePresence } from "framer-motion";
import { useMemo, useState } from "react";

import { Mascot } from "@/components/fun/Mascot";
import { Button } from "@/components/ui/button";
import { useMedicineStreak } from "@/hooks/patient/use-medicine-streak";
import { useNow } from "@/hooks/use-now";
import type { MedicineReminder } from "@/lib/types";
import { DoseCard } from "./DoseCard";
import { PERIODS, isDone, periodOf } from "./periods";
import { StreakPanel } from "./StreakPanel";

/**
 * Today's doses as Morning / Afternoon / Evening / Night cards. Marking a dose uses the same `onMark` as before;
 * this only changes how it looks and feels. Snooze is a local nudge on this page (nothing is saved or sent).
 */
export function TodayTimeline({
  reminders,
  onMark,
  onAddReminder,
}: {
  reminders: MedicineReminder[];
  onMark: (reminderId: number, action: "taken" | "skip") => Promise<void> | void;
  onAddReminder: () => void;
}) {
  const [snoozed, setSnoozed] = useState<Record<number, number>>({});
  const now = useNow(true, 30_000);
  const version = reminders.map((r) => `${r.id}${r.status}`).join(",");
  const streak = useMedicineStreak(version);

  const { pending, done } = useMemo(() => {
    const sorted = [...reminders].sort((a, b) => new Date(a.reminder_time).getTime() - new Date(b.reminder_time).getTime());
    return { pending: sorted.filter((r) => !isDone(r)), done: sorted.filter(isDone) };
  }, [reminders]);
  const taken = reminders.filter((r) => r.status === "TAKEN").length;
  // The next dose to take: the first one not snoozed (late ones first, since they are earliest).
  const nextId = pending.find((r) => !(snoozed[r.id] > now))?.id ?? null;

  if (reminders.length === 0) {
    return (
      <div data-neon="cyan" className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line p-8 text-center">
        <Mascot mood="sleepy" />
        <p className="text-base font-semibold text-ink">Nothing due today</p>
        <p className="max-w-sm text-sm text-ink-muted">You have no medicine reminders for today. If a doctor gave you a medicine, add a reminder so you do not forget a dose.</p>
        <Button variant="secondary" onClick={onAddReminder}>
          Add a reminder
        </Button>
      </div>
    );
  }

  const allDone = pending.length === 0;
  return (
    <div data-neon="cyan" className="space-y-5">
      <StreakPanel taken={taken} total={reminders.length} streak={streak} />
      {allDone ? (
        <div className="flex items-center gap-4 rounded-card border border-emerald-200 bg-emerald-50/70 p-4" role="status">
          <Mascot mood="cheer" size={72} />
          <div>
            <p className="text-base font-semibold text-ink">All done for today!</p>
            <p className="text-sm text-ink-muted">Every dose for today is taken or skipped. See you at the next one.</p>
          </div>
        </div>
      ) : null}

      {PERIODS.map((period) => {
        const items = pending.filter((r) => periodOf(r.reminder_time) === period.id);
        if (items.length === 0) return null;
        return (
          <section key={period.id} aria-labelledby={`period-${period.id}`}>
            <h3 id={`period-${period.id}`} className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
              {period.label} <span className="text-xs font-normal text-ink-muted">{period.hint}</span>
            </h3>
            <ul className="space-y-3">
              <AnimatePresence initial={false}>
                {items.map((r) => (
                  <DoseCard
                    key={r.id}
                    reminder={r}
                    now={now}
                    isNext={r.id === nextId}
                    snoozedUntil={snoozed[r.id] ?? null}
                    onTaken={async (id) => void (await onMark(id, "taken"))}
                    onSkip={async (id) => void (await onMark(id, "skip"))}
                    onSnooze={(id, until) => setSnoozed((s) => ({ ...s, [id]: until }))}
                  />
                ))}
              </AnimatePresence>
            </ul>
          </section>
        );
      })}

      {done.length ? (
        <section aria-labelledby="period-done">
          <h3 id="period-done" className="mb-2 text-sm font-semibold text-ink">
            Done <span className="text-xs font-normal text-ink-muted">({done.length})</span>
          </h3>
          <ul className="space-y-2">
            <AnimatePresence initial={false}>
              {done.map((r) => (
                <DoseCard key={r.id} reminder={r} now={now} isNext={false} snoozedUntil={null} onTaken={async () => {}} onSkip={async () => {}} onSnooze={() => {}} />
              ))}
            </AnimatePresence>
          </ul>
        </section>
      ) : null}
    </div>
  );
}
