"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import { HeartBounce } from "@/components/fun/HeartBounce";
import { PageContainer, PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { useVitals } from "@/hooks/vitals/use-vitals";
import type { VitalsKind } from "@/lib/types";
import { PrivacyCard } from "./PrivacyCard";
import { ReadingsHistory } from "./ReadingsHistory";
import { ReadingToday, WeightToday } from "./TrackerToday";
import { TrendCard } from "./TrendCard";
import { VitalTiles } from "./VitalTiles";

/** /dashboard/patient/vitals: blood pressure, blood sugar, weight and BMI, one tab each. */
export function VitalsTrackerView() {
  const guard = useAuthGuard("patient");
  if (guard.status === "checking") return <PageLoader message="Checking your session..." />;
  if (guard.status === "error") return <ErrorState message={guard.message} />;
  return <VitalsContent />;
}

function VitalsContent() {
  const vitals = useVitals();
  const [kind, setKind] = useState<VitalsKind>("bp");
  const { overview } = vitals;
  const [heart, setHeart] = useState(false);
  const saved = async <T extends { ok: boolean }>(run: Promise<T>) => {
    const result = await run;
    if (result.ok) setHeart(true);
    return result;
  };

  return (
    <PageContainer neon="pink">
      <HeartBounce show={heart} onDone={() => setHeart(false)} />
      <PageHeader
        eyebrow="Health tracker"
        title="Blood pressure, sugar and weight"
        description="Log a reading in a few seconds, see how you are doing over time, and get a gentle heads-up when something looks worth a doctor's attention."
      />
      {vitals.error ? (
        <ErrorState message={vitals.error} onRetry={vitals.retry} />
      ) : !overview ? (
        <div className="space-y-5">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={6} />
        </div>
      ) : (
        <div className="space-y-5">
          {overview.pregnancy_note ? <Alert tone="info">{overview.pregnancy_note}</Alert> : null}
          <VitalTiles overview={overview} active={kind} onSelect={setKind} version={vitals.version} />
          <div className="flex justify-end">
            <Button
              data-neon="pink"
              size="lg"
              icon={<Plus className="h-5 w-5" />}
              onClick={() => document.querySelector<HTMLInputElement>("#tracker-panel form input")?.focus()}
            >
              Add reading
            </Button>
          </div>
          <div id="tracker-panel" role="tabpanel" aria-labelledby={`tab-${kind}`} className="space-y-5">
            {kind === "weight" ? (
              <WeightToday weight={overview.weight} pregnant={overview.pregnant} busy={vitals.busy} onAdd={(kg) => saved(vitals.addWeight(kg))} />
            ) : (
              <ReadingToday key={`today-${kind}`} kind={kind} today={overview[kind]} busy={vitals.busy} onAdd={(input) => saved(vitals.addReading(input))} />
            )}
            <TrendCard key={`trend-${kind}`} kind={kind} version={vitals.version} />
            {kind !== "weight" ? <ReadingsHistory key={`history-${kind}`} kind={kind} version={vitals.version} busy={vitals.busy} onRemove={vitals.removeReading} /> : null}
          </div>
          <Alert tone="info">{overview.advisory_note}</Alert>
          <PrivacyCard settings={overview.settings} busy={vitals.busy} onSave={vitals.saveSettings} onDeleteAll={vitals.deleteAll} />
        </div>
      )}
    </PageContainer>
  );
}
