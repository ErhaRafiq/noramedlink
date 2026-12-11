"use client";

import { useState } from "react";
import { Settings2 } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useCycle } from "@/hooks/cycle/use-cycle";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { isoDate } from "@/lib/cycle";
import { CycleCalendar } from "./CycleCalendar";
import { DayLogCard } from "./DayLogCard";
import { InsightsCard } from "./InsightsCard";
import { PeriodHistoryCard } from "./PeriodHistoryCard";
import { PrivacyCard } from "./PrivacyCard";
import { SetupCard } from "./SetupCard";
import { TodayCard } from "./TodayCard";

/** /dashboard/patient/cycle: opt-in setup, then today, calendar, daily log, history, averages and privacy. */
export function CycleView() {
  const guard = useAuthGuard("patient");
  if (guard.status === "checking") return <PageLoader message="Checking your session..." />;
  if (guard.status === "error") return <ErrorState message={guard.message} />;
  return <CycleContent />;
}

function CycleContent() {
  const cycle = useCycle();
  const [selected, setSelected] = useState(() => isoDate(new Date()));
  const [editingSettings, setEditingSettings] = useState(false);
  const { overview } = cycle;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Cycle tracking"
        title="Your cycle"
        description="Track your period, see estimates for the next one, and keep a private daily log."
        actions={
          overview?.available && overview.set_up ? (
            <Button variant="secondary" size="sm" icon={<Settings2 className="h-3.5 w-3.5" />} onClick={() => setEditingSettings((v) => !v)}>
              Usual lengths
            </Button>
          ) : null
        }
      />
      {cycle.error ? (
        <ErrorState message={cycle.error} onRetry={cycle.retry} />
      ) : !overview ? (
        <div className="space-y-5">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={6} />
        </div>
      ) : !overview.available ? (
        <Alert tone="info">Cycle tracking is only available for female patients.</Alert>
      ) : !overview.set_up || !overview.settings ? (
        <SetupCard initial={null} busy={cycle.busy === "settings"} onSave={cycle.setUp} />
      ) : (
        <div className="space-y-5">
          <TodayCard overview={overview} busy={cycle.busy} onStart={cycle.startToday} onEnd={cycle.endToday} />
          {editingSettings ? (
            <SetupCard initial={overview.settings} busy={cycle.busy === "settings"} onSave={cycle.setUp} onDone={() => setEditingSettings(false)} />
          ) : null}
          <div className="grid gap-5 lg:grid-cols-2">
            <CycleCalendar version={cycle.version} selected={selected} onSelect={setSelected} />
            <DayLogCard key={selected} day={selected} busy={cycle.busy === "log"} onSave={cycle.saveLog} />
          </div>
          <InsightsCard averages={overview.averages} warnings={overview.warnings} paused={overview.paused} />
          <PeriodHistoryCard
            version={cycle.version}
            busy={cycle.busy === "period"}
            onAdd={cycle.addPeriod}
            onChange={cycle.changePeriod}
            onRemove={cycle.removePeriod}
          />
          <PrivacyCard settings={overview.settings} busy={cycle.busy} onSave={cycle.setUp} onDeleteAll={cycle.deleteAll} />
        </div>
      )}
    </PageContainer>
  );
}
