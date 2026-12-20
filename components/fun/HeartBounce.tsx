"use client";

import { Heart } from "lucide-react";
import { useEffect } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-media-query";

/** A heart that bounces for a moment when a reading is saved. Nothing is shown with prefers-reduced-motion. */
export function HeartBounce({ show, onDone }: { show: boolean; onDone: () => void }) {
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    if (!show) return;
    const t = window.setTimeout(onDone, reduced ? 0 : 700);
    return () => window.clearTimeout(t);
  }, [show, reduced, onDone]);
  if (!show || reduced) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center" aria-hidden>
      <Heart className="fx-bounce-in h-24 w-24 fill-[color:var(--neon-pink)] text-white drop-shadow-lg" />
    </div>
  );
}
