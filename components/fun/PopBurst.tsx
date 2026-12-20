"use client";

import { useMemo } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-media-query";

const COLORS = ["#ff4fd8", "#22d3ee", "#a3ff12", "#8b5cf6", "#ffd34d"];

/**
 * A cartoon "POP!" with small stars, for 400 ms. Put it inside a `relative` parent and render it only at the moment
 * of success. Nothing at all appears with prefers-reduced-motion.
 */
export function PopBurst({ word = "POP!" }: { word?: string }) {
  const reduced = usePrefersReducedMotion();
  const stars = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return { x: Math.cos(angle) * 46, y: Math.sin(angle) * 34, c: COLORS[i % COLORS.length], d: i * 12 };
      }),
    [],
  );
  if (reduced) return null;
  return (
    <span className="fx-pop" aria-hidden>
      {stars.map((s, i) => (
        <span key={i} className="fx-spark" style={{ ["--x" as string]: `${s.x}px`, ["--y" as string]: `${s.y}px`, ["--c" as string]: s.c, ["--d" as string]: `${s.d}ms` }} />
      ))}
      <span className="fx-pop-word">{word}</span>
    </span>
  );
}

/** Confetti for the moment a dose is taken: a small burst that falls and fades in 400 ms. */
export function Confetti({ count = 16 }: { count?: number }) {
  const reduced = usePrefersReducedMotion();
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: (i - count / 2) * 9 + ((i * 37) % 13),
        y: 40 + ((i * 53) % 50),
        r: ((i * 71) % 360) - 180,
        c: COLORS[i % COLORS.length],
      })),
    [count],
  );
  if (reduced) return null;
  return (
    <span className="fx-confetti" aria-hidden>
      {bits.map((b, i) => (
        <i key={i} style={{ ["--x" as string]: `${b.x}px`, ["--y" as string]: `${b.y}px`, ["--r" as string]: `${b.r}deg`, ["--c" as string]: b.c }} />
      ))}
    </span>
  );
}
