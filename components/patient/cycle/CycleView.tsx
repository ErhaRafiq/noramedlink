"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useCycle } from "@/hooks/cycle/use-cycle";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { cn } from "@/lib/cn";
import { isoDate } from "@/lib/cycle";
import type { CycleDayLogInput } from "@/lib/types";
import { CycleCalendar } from "./CycleCalendar";
import { CycleHome } from "./CycleHome";
import { InsightsCard } from "./InsightsCard";
import { LogSheet } from "./LogSheet";
import { MorePanel } from "./MorePanel";
import { Onboarding } from "./Onboarding";
import { UndoToast, useUndoToast } from "./UndoToast";

const TABS = [
  { id: "home", label: "Home" },
  { id: "calendar", label: "Calendar" },
  { id: "insights", label: "Insights" },
  { id: "more", label: "More" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const THEME_KEY = "nora_cycle_theme";
const THEME_EVENT = "nora-cycle-theme";

function subscribeTheme(callback: () => void) {
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readTheme() {
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark";
  } catch {
    return false;
  }
}

/** /dashboard/patient/cycle: a rose-and-lavender section (with an optional plum dark mode) inside the otherwise indigo site. */
export function CycleView() {
  const guard = useAuthGuard("patient");
  if (guard.status === "checking") return <PageLoader message="Checking your session..." />;
  if (guard.status === "error") return <ErrorState message={guard.message} />;
  return <CycleContent />;
}

function CycleContent() {
  const cycle = useCycle();
  const { overview } = cycle;
  const [tab, setTab] = useState<Tab>("home");
  const [sheetDay, setSheetDay] = useState<string | null>(null);
  const dark = useSyncExternalStore(subscribeTheme, readTheme, () => false);
  const undo = useUndoToast();
  const discreet = Boolean(overview?.settings?.discreet);
  const word = (text: string) => (discreet ? text.replace(/period/g, "cycle").replace(/Period/g, "Cycle") : text);

  function changeDark(value: boolean) {
    try {
      window.localStorage.setItem(THEME_KEY, value ? "dark" : "light");
    } catch {
      /* private mode: the choice lasts until reload */
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  }

  async function logSheetSave(day: string, input: CycleDayLogInput, before: CycleDayLogInput) {
    const result = await cycle.saveLog(day, input);
    if (result.ok) undo.show("Saved", () => void cycle.saveLog(day, before));
    return result;
  }

  async function start() {
    const result = await cycle.startToday();
    const id = (result.ok && (result.data as { current_period?: { id: number } | null } | undefined)?.current_period?.id) || null;
    if (result.ok) undo.show(word("Period started today"), id ? () => void cycle.removePeriod(id) : undefined);
    return result;
  }

  async function end() {
    const period = overview?.current_period;
    const result = await cycle.endToday();
    if (result.ok) undo.show(word("Period ended today"), period ? () => void cycle.changePeriod(period.id, { start_date: period.start_date, end_date: null }) : undefined);
    return result;
  }

  async function addPast(date: string) {
    const result = await cycle.addPeriod({ start_date: date });
    if (result.ok) undo.show(word("Past period added"));
    return result;
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-6 sm:px-6">
      <div className={cn("cy", dark && "cy-dark")} data-cycle-theme={dark ? "dark" : "light"}>
        <header className="px-2 pb-4 pt-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-ink-muted">{discreet ? "Wellness log" : "Cycle tracking"}</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{discreet ? "Your log" : "Your cycle"}</h1>
        </header>
        {cycle.error ? (
          <ErrorState message={cycle.error} onRetry={cycle.retry} />
        ) : !overview ? (
          <div className="space-y-4">
            <SkeletonCard lines={4} />
            <SkeletonCard lines={6} />
          </div>
        ) : !overview.available ? (
          <div className="cy-card space-y-2">
            <Alert tone="info">Cycle tracking is only available for female patients.</Alert>
            <p className="text-sm font-semibold text-ink-muted">
              If your gender is not set yet, you can add it in your <Link href="/profile" className="underline">profile</Link>. We never guess it.
            </p>
          </div>
        ) : !overview.set_up || !overview.settings ? (
          <Onboarding busy={cycle.busy === "settings"} onSave={cycle.setUp} />
        ) : (
          <>
            <nav aria-label="Cycle sections" className="cy-card mb-4 flex gap-1 !p-1.5">
              {TABS.map((t) => (
                <button key={t.id} type="button" className="cy-tab" aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </nav>
            {tab === "home" ? (
              <CycleHome
                overview={overview}
                busy={cycle.busy}
                version={cycle.version}
                discreet={discreet}
                onStart={start}
                onEnd={end}
                onLog={setSheetDay}
                onLateChoice={cycle.lateChoice}
                onAddPast={addPast}
              />
            ) : null}
            {tab === "calendar" ? <CycleCalendar version={cycle.version} selected={isoDate(new Date())} onSelect={setSheetDay} /> : null}
            {tab === "insights" ? <InsightsCard averages={overview.averages} warnings={overview.warnings} paused={overview.paused} version={cycle.version} /> : null}
            {tab === "more" ? (
              <MorePanel
                settings={overview.settings}
                busy={cycle.busy}
                version={cycle.version}
                dark={dark}
                onDark={changeDark}
                onSave={cycle.setUp}
                onAdd={cycle.addPeriod}
                onChange={cycle.changePeriod}
                onRemove={cycle.removePeriod}
                onDeleteAll={cycle.deleteAll}
              />
            ) : null}
            <LogSheet day={sheetDay} busy={cycle.busy === "log"} onClose={() => setSheetDay(null)} onSave={logSheetSave} />
          </>
        )}
        <UndoToast state={undo.state} onClear={undo.clear} />
      </div>
    </div>
  );
}
