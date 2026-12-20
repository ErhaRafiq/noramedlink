"use client";

import { Activity, Droplet, Scale, type LucideIcon } from "lucide-react";

import { CountUp } from "@/components/fun/CountUp";
import { Sparkline } from "@/components/fun/Sparkline";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useVitalsTrend } from "@/hooks/vitals/use-vitals";
import { cn } from "@/lib/cn";
import { toneOf } from "@/lib/vitals";
import type { VitalCategory, VitalsKind, VitalsOverview } from "@/lib/types";

type TileData = { icon: LucideIcon; label: string; unit: string; value: number[]; decimals?: number; category: VitalCategory | null; note: string; empty: string };

function tileData(kind: VitalsKind, o: VitalsOverview): TileData {
  if (kind === "bp") {
    const last = o.bp.last;
    return {
      icon: Activity,
      label: "Blood pressure",
      unit: "mmHg",
      value: last && last.systolic !== null && last.diastolic !== null ? [last.systolic, last.diastolic] : [],
      category: last?.category ?? null,
      note: o.bp.warnings.length ? "There is a note for you. Tap to read it." : last ? "Latest reading" : "",
      empty: "No reading yet",
    };
  }
  if (kind === "sugar") {
    const last = o.sugar.last;
    return {
      icon: Droplet,
      label: "Blood sugar",
      unit: "mg/dL",
      value: last && last.glucose_mg_dl !== null ? [last.glucose_mg_dl] : [],
      category: last?.category ?? null,
      note: o.sugar.warnings.length ? "There is a note for you. Tap to read it." : (last?.context_label ?? ""),
      empty: "No reading yet",
    };
  }
  return {
    icon: Scale,
    label: "Weight and BMI",
    unit: "kg",
    value: o.weight.last_kg !== null ? [o.weight.last_kg] : [],
    decimals: 1,
    category: o.weight.band,
    note: o.weight.warnings.length ? "There is a note for you. Tap to read it." : o.weight.bmi !== null ? `BMI ${o.weight.bmi}` : "",
    empty: "No weight yet",
  };
}

/** Three glass tiles (blood pressure, sugar, weight). Each is also the tab that opens that tracker's page below. */
export function VitalTiles({ overview, active, onSelect, version }: { overview: VitalsOverview; active: VitalsKind; onSelect: (kind: VitalsKind) => void; version: number }) {
  return (
    <div role="tablist" aria-label="Choose a tracker" data-neon="pink" className="grid gap-3 sm:grid-cols-3">
      {(["bp", "sugar", "weight"] as const).map((kind) => (
        <Tile key={kind} kind={kind} data={tileData(kind, overview)} active={active === kind} onSelect={() => onSelect(kind)} version={version} />
      ))}
    </div>
  );
}

function Tile({ kind, data, active, onSelect, version }: { kind: VitalsKind; data: TileData; active: boolean; onSelect: () => void; version: number }) {
  const Icon = data.icon;
  const { trend } = useVitalsTrend(kind, 7, version);
  const spark = (trend?.points ?? []).map((p) => (kind === "bp" ? p.systolic : p.value)).filter((v): v is number => typeof v === "number");
  const has = data.value.length > 0;
  return (
    <button
      type="button"
      role="tab"
      id={`tab-${kind}`}
      aria-selected={active}
      aria-controls="tracker-panel"
      data-fx
      onClick={onSelect}
      className={cn(
        "fx-wiggle min-w-0 rounded-card border p-4 text-left backdrop-blur transition",
        "bg-white/70 shadow-card hover:bg-white focus-visible:shadow-focus",
        active ? "border-[color:var(--neon-pink)] ring-2 ring-[color:var(--neon-pink)]/30" : "border-line",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-ink">
          <Icon className="h-5 w-5 text-[color:var(--neon-pink)]" aria-hidden /> {data.label}
        </span>
        {data.category ? <Badge tone={toneOf(data.category)}>{data.category.label}</Badge> : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        {has ? (
          <p className="text-3xl font-bold tracking-tight text-ink">
            {data.value.map((v, i) => (
              <span key={i}>
                {i > 0 ? "/" : ""}
                <CountUp value={v} decimals={data.decimals ?? 0} />
              </span>
            ))}
            <span className="ml-1 text-sm font-medium text-ink-muted">{data.unit}</span>
          </p>
        ) : (
          <p className="text-sm text-ink-muted">{data.empty}</p>
        )}
        {trend ? <Sparkline values={spark} /> : has ? <Skeleton className="h-7 w-24" /> : null}
      </div>
      {data.note ? <p className="mt-2 text-xs text-ink-muted">{data.note}</p> : null}
    </button>
  );
}
