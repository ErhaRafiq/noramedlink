"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { GiftBox } from "@/components/streaks/characters";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { sounds } from "@/lib/streak-sound";
import type { Award } from "@/lib/types";

type Side = "patient" | "doctor";
export type Celebration = { award: Award; message: string; side: Side; levelName?: string };
type Step = { kind: "toast"; c: Celebration } | { kind: "reward"; c: Celebration } | { kind: "level"; c: Celebration };

const COLORS = { patient: ["#4f46e5", "#7c3aed", "#f97316", "#eab308", "#16a34a"], doctor: ["#d6246e", "#f0559b", "#f97316", "#eab308", "#16a34a"] };
const PIECES = Array.from({ length: 48 }, (_, i) => i);

function Confetti({ side }: { side: Side }) {
  return (
    <div className="sk-confetti" aria-hidden>
      {PIECES.map((i) => {
        const angle = (i / PIECES.length) * Math.PI * 2 + (i % 3) * 0.2;
        const dist = 90 + ((i * 37) % 120);
        return (
          <i
            key={i}
            style={
              {
                "--c": COLORS[side][i % COLORS[side].length],
                "--x": `${Math.cos(angle) * dist}px`,
                "--y": `${Math.sin(angle) * dist + 40}px`,
                "--r": `${(i * 53) % 360}deg`,
                "--d": `${(i % 6) * 30}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

const Ctx = createContext<(c: Celebration) => void>(() => undefined);
export const useCelebrate = () => useContext(Ctx);

/** Shows what was just earned: a toast, a floating number, confetti, then (one at a time) the reward and level-up cards. */
export function CelebrateProvider({ side, children }: { side: Side; children: ReactNode }) {
  const reduced = usePrefersReducedMotion();
  const [queue, setQueue] = useState<Step[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const current = queue[0];

  const celebrate = useCallback(
    (c: Celebration) => {
      const steps: Step[] = [{ kind: "toast", c }];
      if (c.award.reward) steps.push({ kind: "reward", c });
      if (c.award.level_up) steps.push({ kind: "level", c });
      setQueue((q) => [...q, ...steps]);
    },
    [],
  );
  const next = useCallback(() => {
    setOpen(false);
    setQueue((q) => q.slice(1));
  }, []);

  useEffect(() => {
    if (!current) return;
    if (current.kind === "toast") {
      if (current.c.award.points_awarded > 0) sounds.coin();
      if (reduced) {
        timer.current = window.setTimeout(next, 1800); // shown at once, without motion
      } else {
        timer.current = window.setTimeout(next, 2200);
      }
    } else {
      sounds.jingle();
    }
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [current, next, reduced]);

  const value = useMemo(() => celebrate, [celebrate]);
  const c = current?.c;
  return (
    <Ctx.Provider value={value}>
      {children}
      {current?.kind === "toast" && c ? (
        <>
          <div className="sk" data-side={side}>
            {c.award.points_awarded > 0 ? <span className="sk-float-pts" aria-hidden>+{c.award.points_awarded}</span> : null}
            <p role="status" className="sk-toast">
              ✓ {c.message}
              {c.award.new_badges.length > 0 ? ` · New badge!` : ""}
            </p>
            {!reduced && c.award.points_awarded > 0 ? <Confetti side={side} /> : null}
          </div>
        </>
      ) : null}
      {current?.kind === "reward" && c?.award.reward ? (
        <div className="sk" data-side={side}>
          <div className="sk-overlay" role="dialog" aria-modal="true" aria-label="Your check-in reward">
            <div className={`sk-overlay-card ${open ? "sk-lid-off" : ""}`}>
              <div className="sk-rays" aria-hidden />
              <p className="text-sm font-bold text-[var(--sk-mute)]">Check-in reward</p>
              <div className="my-2 flex justify-center">
                <GiftBox open={open} />
              </div>
              {open ? (
                <p className="sk-grad-text sk-rise" style={{ fontSize: 30 }}>
                  {c.award.reward.kind === "freeze" ? "A streak freeze!" : `+${c.award.reward.points} points`}
                </p>
              ) : (
                <p className="text-sm text-[var(--sk-mute)]">Tap the gift to open it. Every 4th check-in earns a streak freeze.</p>
              )}
              <button
                type="button"
                className="sk-btn mt-4"
                data-live={!open}
                onClick={() => {
                  if (!open) {
                    setOpen(true);
                    sounds.jingle();
                  } else next();
                }}
              >
                {open ? "Collect" : "Open"}
              </button>
            </div>
          </div>
          {!reduced && open ? <Confetti side={side} /> : null}
        </div>
      ) : null}
      {current?.kind === "level" && c ? (
        <div className="sk" data-side={side}>
          <div className="sk-overlay" role="dialog" aria-modal="true" aria-label="Level up">
            <div className="sk-overlay-card">
              <div className="sk-rays" aria-hidden />
              <p className="text-sm font-bold text-[var(--sk-mute)]">Level up!</p>
              <p className="sk-grad-text sk-rise">Level {c.award.level.level}</p>
              {c.levelName ? <p className="text-lg font-extrabold">{c.levelName}</p> : null}
              <button type="button" className="sk-btn mt-5" data-live onClick={next}>
                Keep going
              </button>
            </div>
          </div>
          {!reduced ? <Confetti side={side} /> : null}
        </div>
      ) : null}
    </Ctx.Provider>
  );
}
