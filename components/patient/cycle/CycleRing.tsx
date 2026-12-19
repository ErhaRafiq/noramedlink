import { Droplets, Sparkles } from "lucide-react";

import { CONFIDENCE_LABEL, PHASE_LABEL, daysBetween, ringSegments } from "@/lib/cycle";
import type { CycleOverview } from "@/lib/types";

const SIZE = 248;
const STROKE = 22;
const RADIUS = (SIZE - STROKE) / 2;
const CIRC = 2 * Math.PI * RADIUS;
const COLOUR = { period: "var(--cy-rose)", follicular: "var(--cy-lavender)", fertile: "var(--cy-mint)", luteal: "var(--cy-peach)" } as const;
const NAME = { period: "Period", follicular: "Before fertile window", fertile: "Fertile window (estimate)", luteal: "Before next period" } as const;

/** The cycle as a ring: period, follicular, fertile window and luteal segments, a dot on today, and the headline in the centre. */
export function CycleRing({ overview, wording }: { overview: CycleOverview; wording: (text: string) => string }) {
  const { today, prediction, settings } = overview;
  const length = prediction?.cycle_length ?? settings?.usual_cycle_length ?? 28;
  const periodLength = overview.current_period?.length_days ?? settings?.usual_period_length ?? 5;
  const start = overview.last_period_start;
  const hasCycle = Boolean(start) && !overview.paused;
  let fertileFrom: number | null = null;
  let fertileTo: number | null = null;
  if (hasCycle && prediction && start) {
    fertileFrom = daysBetween(start, prediction.fertile_start);
    fertileTo = daysBetween(start, prediction.fertile_end);
  }
  const segments = hasCycle ? ringSegments(length, periodLength, fertileFrom, fertileTo) : [];
  const dayIndex = hasCycle && today?.cycle_day ? Math.min(today.cycle_day - 1, length - 1) : null;
  const angle = dayIndex === null ? null : ((dayIndex + 0.5) / length) * 2 * Math.PI - Math.PI / 2;
  const gap = 0.012 * CIRC;

  return (
    <div className="relative mx-auto" style={{ width: SIZE, maxWidth: "100%", aspectRatio: "1" }}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full -rotate-90" role="img" aria-label={hasCycle ? `Cycle ring, ${length} day cycle${today?.cycle_day ? `, day ${today.cycle_day}` : ""}` : "Cycle ring, nothing logged yet"}>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--cy-blush)" strokeWidth={STROKE} />
        {segments.map((segment) => {
          const span = ((segment.to - segment.from) / length) * CIRC;
          return (
            <circle
              key={segment.key}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              stroke={COLOUR[segment.key]}
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={`${Math.max(span - gap, 1)} ${CIRC}`}
              strokeDashoffset={-((segment.from / length) * CIRC + gap / 2)}
            />
          );
        })}
      </svg>
      {angle !== null ? (
        <span
          aria-hidden
          className="cy-glow absolute h-6 w-6 rounded-full border-4 border-white bg-[var(--cy-text)]"
          style={{ left: `calc(50% + ${Math.cos(angle) * RADIUS}px * var(--ring-scale, 1) - 12px)`, top: `calc(50% + ${Math.sin(angle) * RADIUS}px * var(--ring-scale, 1) - 12px)` }}
        />
      ) : null}
      <div className="absolute inset-0 grid place-items-center px-10 text-center">
        <div className="min-w-0">
          {overview.paused ? (
            <p className="text-xl font-extrabold">Predictions paused</p>
          ) : hasCycle ? (
            <>
              <p className="text-3xl font-extrabold leading-tight">{wording(today?.headline ?? "")}</p>
              {today?.cycle_day ? (
                <p className="mt-1 text-sm font-semibold text-ink-muted">
                  Cycle day {today.cycle_day}
                  {today.phase ? ` · ${PHASE_LABEL[today.phase] ?? today.phase}` : ""}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <Droplets className="mx-auto h-8 w-8" style={{ color: "var(--cy-rose)" }} aria-hidden />
              <p className="mt-2 text-lg font-extrabold leading-snug">Log your last {wording("period")} to begin</p>
            </>
          )}
          {prediction && !overview.paused ? (
            <p
              className="mt-2 inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold"
              style={{ background: "var(--cy-blush)" }}
              title={prediction.confidence_reason}
            >
              <Sparkles className="h-3 w-3 flex-shrink-0" aria-hidden />
              <span className="truncate">{CONFIDENCE_LABEL[prediction.confidence]}</span>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function RingLegend({ segments }: { segments?: (keyof typeof NAME)[] }) {
  const keys = segments ?? (["period", "follicular", "fertile", "luteal"] as const);
  return (
    <ul className="mt-4 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs font-semibold text-ink-muted" aria-label="Ring key">
      {keys.map((key) => (
        <li key={key} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLOUR[key] }} aria-hidden /> {NAME[key]}
        </li>
      ))}
    </ul>
  );
}
