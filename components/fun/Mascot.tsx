import { cn } from "@/lib/cn";

export type MascotMood = "wave" | "cheer" | "sleepy" | "calm";

/**
 * A small pill with a face. It waves on Home, cheers with stars when every dose is taken and looks sleepy when
 * nothing is due. Decoration only: it carries no information (aria-hidden), and never appears on diagnoses,
 * test results or alerts.
 */
export function Mascot({ mood = "calm", size = 96, className }: { mood?: MascotMood; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      aria-hidden
      focusable="false"
      data-mood={mood}
      className={cn("mascot flex-shrink-0", className)}
    >
      <g transform="rotate(-18 48 52)">
        <rect x="28" y="14" width="40" height="72" rx="20" fill="#fff" stroke="#c42f7a" strokeWidth="3" />
        <path d="M28 50h40v16a20 20 0 0 1-20 20 20 20 0 0 1-20-20z" fill="#ffd1e6" />
        <path d="M28 50h40" stroke="#c42f7a" strokeWidth="3" />
      </g>
      <g>
        {mood === "sleepy" ? (
          <>
            <path d="M37 45q4 3 8 0M53 41q4 3 8 0" stroke="#3b1f3a" strokeWidth="3" strokeLinecap="round" fill="none" />
            <ellipse cx="48" cy="56" rx="3" ry="2.5" fill="#3b1f3a" />
          </>
        ) : (
          <>
            <circle cx="41" cy="44" r="4" fill="#3b1f3a" />
            <circle cx="58" cy="40" r="4" fill="#3b1f3a" />
            <circle cx="42.5" cy="42.5" r="1.4" fill="#fff" />
            <circle cx="59.5" cy="38.5" r="1.4" fill="#fff" />
            <path d={mood === "cheer" ? "M42 53q8 10 16 0z" : "M43 54q6 6 12 0"} fill={mood === "cheer" ? "#c42f7a" : "none"} stroke="#3b1f3a" strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}
        <circle cx="34" cy="53" r="3.5" fill="#ff8fb8" opacity="0.6" />
        <circle cx="62" cy="48" r="3.5" fill="#ff8fb8" opacity="0.6" />
      </g>
      {mood === "wave" ? <path className="arm" d="M14 52q-8-10-4-20" stroke="#c42f7a" strokeWidth="5" strokeLinecap="round" fill="none" /> : null}
      {mood === "sleepy" ? (
        <text className="zzz" x="66" y="22" fontSize="14" fontWeight="800" fill="#7d5f79">
          z z
        </text>
      ) : null}
      {mood === "cheer" ? (
        <>
          <path className="star" d="M12 20l3 6 6 1-5 4 2 7-6-4-6 4 2-7-5-4 6-1z" fill="#ffd34d" />
          <path className="star" d="M80 14l2.5 5 5 .8-4 3.5 1.5 5.5-5-3-5 3 1.5-5.5-4-3.5 5-.8z" fill="#a3ff12" style={{ animationDelay: "0.3s" }} />
        </>
      ) : null}
    </svg>
  );
}
