"use client";

import { animate } from "framer-motion";
import { Award, Crown, Flame as FlameIcon, Moon, Sun, Sunrise, Trophy } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { Face, faceFor, Flame } from "@/components/streaks/characters";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { cn } from "@/lib/cn";
import type { StreakBadge, StreakDay, StreakLevel } from "@/lib/types";

const fmt = (n: number) => n.toLocaleString("en-US");

/** A number that counts from its old value to the new one in 0.9 s and bumps when it goes up. */
export function ScoreNumber({ value, label }: { value: number; label: string }) {
  const reduced = usePrefersReducedMotion();
  const from = useRef(value);
  const [shown, setShown] = useState(value);
  const [bump, setBump] = useState(false);
  useEffect(() => {
    if (reduced || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const rising = value > from.current;
    const controls = animate(from.current, value, {
      duration: 0.9,
      ease: "easeOut",
      onUpdate: (v) => setShown(Math.round(v)),
      onComplete: () => {
        from.current = value;
      },
    });
    if (rising) {
      setBump(true);
      const t = window.setTimeout(() => setBump(false), 450);
      return () => {
        controls.stop();
        window.clearTimeout(t);
      };
    }
    return () => controls.stop();
  }, [value, reduced]);
  return (
    <span className={cn("sk-big inline-block", bump && "sk-bump")} aria-label={label}>
      {fmt(shown)}
    </span>
  );
}

export function ScoreCard({
  title,
  score,
  level,
  levelLabel,
  nextLabel,
  ariaLabel,
  index = 0,
  side,
}: {
  title: string;
  score: number;
  level: StreakLevel;
  levelLabel: string;
  nextLabel: string | null;
  ariaLabel: string;
  index?: number;
  side?: "patient" | "doctor";
}) {
  void side;
  return (
    <section className="sk-card sk-score sk-rise" style={{ "--i": index } as CSSProperties} aria-label={ariaLabel}>
      <p className="text-sm font-semibold opacity-90">{title}</p>
      <ScoreNumber value={score} label={ariaLabel} />
      <p className="mt-1 text-sm font-bold">{levelLabel}</p>
      <div className="sk-bar mt-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level.progress * 100)} aria-label="Progress to the next level">
        <i style={{ width: `${Math.round(level.progress * 100)}%` }} />
      </div>
      <p className="mt-1.5 text-xs font-semibold opacity-90">{level.to_next === null ? "Top level reached" : `${fmt(level.to_next)} to ${nextLabel ?? "the next level"}`}</p>
    </section>
  );
}

export function StreakChip({ value, unit, label }: { value: number; unit?: string; label: string }) {
  return (
    <span className="sk-chip" aria-label={label}>
      <Flame size={22} />
      <span key={value} className="sk-rise">{value}</span>
      {unit ? <span className="text-sm font-bold">{unit}</span> : null}
    </span>
  );
}

export function WeekStrip({ days, title, index = 1 }: { days: StreakDay[]; title: string; index?: number }) {
  return (
    <section className="sk-card sk-rise" style={{ "--i": index } as CSSProperties} aria-label={title}>
      <h2 className="mb-2 text-sm font-extrabold">{title}</h2>
      <ul className="grid grid-cols-7 gap-1.5">
        {days.map((d) => (
          <li key={d.date} className="sk-day" data-kept={d.kept} data-today={d.today}>
            <span>{d.label.slice(0, 3)}</span>
            <span aria-hidden>{d.kept ? "✓" : d.today ? "•" : ""}</span>
            <span className="sr-only">{d.kept ? "kept" : d.today ? "today" : "not kept"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const BADGE_ICONS: Record<string, ReactNode> = {
  first_visit: <Sunrise className="h-6 w-6" aria-hidden />,
  three_in_row: <FlameIcon className="h-6 w-6" aria-hidden />,
  early_bird: <Sun className="h-6 w-6" aria-hidden />,
  five_streak: <Trophy className="h-6 w-6" aria-hidden />,
  on_time_pro: <Moon className="h-6 w-6" aria-hidden />,
  perfect_day: <Award className="h-6 w-6" aria-hidden />,
  week_streak: <FlameIcon className="h-6 w-6" aria-hidden />,
  hundred_patients: <Trophy className="h-6 w-6" aria-hidden />,
};

export function BadgesRow({ badges, index = 4 }: { badges: StreakBadge[]; index?: number }) {
  return (
    <section className="sk-card sk-rise" style={{ "--i": index } as CSSProperties} aria-label="Badges">
      <h2 className="mb-3 text-sm font-extrabold">Badges</h2>
      <ul className="grid grid-cols-4 gap-2 text-center">
        {badges.map((b) => (
          <li key={b.id} className="grid justify-items-center gap-1">
            <span className="sk-badge" data-locked={!b.earned}>{BADGE_ICONS[b.id]}</span>
            <span className="text-xs font-bold leading-tight">{b.name}</span>
            <span className="sr-only">{b.earned ? "earned" : "locked"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type BoardRow = { rank: number; name: string; streak: number; points: number; is_me: boolean };

/** Doctors only; first names and titles, never anything medical. Rows slide when ranks change. */
export function Leaderboard({ rows, title, index = 5 }: { rows: BoardRow[]; title: string; index?: number }) {
  return (
    <section className="sk-card sk-rise" style={{ "--i": index } as CSSProperties} aria-label={title}>
      <h2 className="mb-2 text-sm font-extrabold">{title}</h2>
      <ol className="space-y-1">
        {rows.map((r, i) => (
          <li key={r.name + r.rank} className="sk-row" data-me={r.is_me}>
            <span className="relative text-sm font-extrabold">
              {r.rank === 1 ? <Crown className="absolute -top-3 left-0 h-3.5 w-3.5 text-[var(--sk-gold)]" aria-hidden /> : null}
              {r.rank}
            </span>
            <Face size={36} {...faceFor(i + r.name.length * 7)} coat />
            <span className="min-w-0 truncate text-sm font-bold">{r.name}{r.is_me ? " (you)" : ""}</span>
            <span className="text-xs font-bold text-[#9a4a00]" aria-label={`${r.streak} day streak`}>🔥 {r.streak}</span>
            <span className="text-sm font-extrabold" aria-label={`${r.points} points this week`}>{fmt(r.points)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
