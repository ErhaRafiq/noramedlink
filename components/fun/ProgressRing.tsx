"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

import { usePrefersReducedMotion } from "@/hooks/use-media-query";

/** A ring that fills smoothly to `value` of `max`. The centre holds whatever the caller puts in it. */
export function ProgressRing({
  value,
  max,
  size = 112,
  color = "var(--neon-cyan)",
  label,
  children,
}: {
  value: number;
  max: number;
  size?: number;
  color?: string;
  label: string;
  children?: ReactNode;
}) {
  const reduced = usePrefersReducedMotion();
  const stroke = 10;
  const r = (size - stroke) / 2;
  const circumference = 2 * Math.PI * r;
  const share = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: reduced ? circumference * (1 - share) : circumference }}
          animate={{ strokeDashoffset: circumference * (1 - share) }}
          transition={{ duration: reduced ? 0 : 0.4, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
