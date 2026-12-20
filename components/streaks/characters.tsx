"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";

/** Flat, friendly decoration. All of these are aria-hidden: they carry no information. */

const SKINS = ["#f5d0b0", "#e8b48a", "#c98d62", "#9b6540", "#6e4529"];
const HAIRS = ["#2b1b12", "#4a2c1a", "#8a5a2b", "#1c1c28", "#b8541c"];
const BGS = ["#e0e7ff", "#fce7f3", "#dcfce7", "#fef3c7", "#e0f2fe", "#ede9fe"];
type Style = "short" | "long" | "bun" | "hijab";
const STYLES: Style[] = ["short", "long", "bun", "hijab"];

/** A default face made from the user's id, so the same person always looks the same. */
export function faceFor(id: number): { bg: string; skin: string; hair: string; style: Style } {
  return { bg: BGS[id % BGS.length], skin: SKINS[(id * 3) % SKINS.length], hair: HAIRS[(id * 5) % HAIRS.length], style: STYLES[(id * 7) % STYLES.length] };
}

export function Face({
  size = 40,
  bg = "#e0e7ff",
  skin = "#f5d0b0",
  hair = "#2b1b12",
  style = "short",
  beard = false,
  coat = false,
  className,
}: {
  size?: number;
  bg?: string;
  skin?: string;
  hair?: string;
  style?: Style;
  beard?: boolean;
  coat?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden focusable="false" className={cn("flex-shrink-0", className)}>
      <circle cx="24" cy="24" r="24" fill={bg} />
      {coat ? <path d="M6 48c2-10 10-14 18-14s16 4 18 14z" fill="#fff" stroke="#d6d9ea" /> : <path d="M8 48c2-9 9-13 16-13s14 4 16 13z" fill="#7c83fd" />}
      {style === "hijab" ? <path d="M10 26c0-12 6-18 14-18s14 6 14 18c0 10-6 18-14 18S10 36 10 26z" fill="#6d5bd0" /> : null}
      {style === "long" ? <path d="M10 22c0-10 6-14 14-14s14 4 14 14v18H10z" fill={hair} /> : null}
      <ellipse cx="24" cy="25" rx="10" ry="11.5" fill={skin} />
      {style === "short" ? <path d="M13 22c0-8 5-11 11-11s11 3 11 11c-3-4-8-6-11-6s-8 2-11 6z" fill={hair} /> : null}
      {style === "bun" ? (
        <>
          <circle cx="24" cy="9" r="5" fill={hair} />
          <path d="M13 22c0-8 5-11 11-11s11 3 11 11c-3-4-8-6-11-6s-8 2-11 6z" fill={hair} />
        </>
      ) : null}
      {style === "long" ? <path d="M13 22c0-7 5-10 11-10s11 3 11 10c-3-3-8-5-11-5s-8 2-11 5z" fill={hair} /> : null}
      {style === "hijab" ? <path d="M14 24c0-7 4-11 10-11s10 4 10 11c-3-3-6-4-10-4s-7 1-10 4z" fill="#6d5bd0" /> : null}
      {beard ? <path d="M15 28c1 8 5 10 9 10s8-2 9-10c-3 3-6 4-9 4s-6-1-9-4z" fill={hair} /> : null}
      <g className="sk-blink">
        <circle cx="20" cy="26" r="1.6" fill="#2b2b3a" />
        <circle cx="28" cy="26" r="1.6" fill="#2b2b3a" />
      </g>
      <path d="M20.5 31c1.2 1.4 5.8 1.4 7 0" stroke="#7a3b2e" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <circle cx="17.5" cy="29.5" r="1.8" fill="#f4a3a3" opacity="0.5" />
      <circle cx="30.5" cy="29.5" r="1.8" fill="#f4a3a3" opacity="0.5" />
    </svg>
  );
}

/** The pill buddy: tap it and it spins and says something friendly. */
export function PillBuddy({ size = 84, lines, className }: { size?: number; lines: string[]; className?: string }) {
  const [spin, setSpin] = useState(0);
  const [say, setSay] = useState<string | null>(null);
  const tap = () => {
    setSpin((n) => n + 1);
    setSay(lines[spin % lines.length]);
    window.setTimeout(() => setSay(null), 2600);
  };
  return (
    <span className={cn("relative inline-block", className)}>
      <button type="button" className="sk-tap" onClick={tap} aria-label="Pill buddy: tap for a tip">
        <svg key={spin} viewBox="0 0 96 96" width={size} height={size} aria-hidden focusable="false" className={spin ? "sk-spin-once" : "sk-float"}>
          <g transform="rotate(-18 48 52)">
            <rect x="28" y="12" width="40" height="74" rx="20" fill="#c7d2fe" />
            <path d="M28 50h40v16a20 20 0 0 1-20 20 20 20 0 0 1-20-20z" fill="#4f46e5" />
            <g className="sk-blink">
              <circle cx="40" cy="44" r="4.2" fill="#fff" />
              <circle cx="56" cy="44" r="4.2" fill="#fff" />
              <circle cx="41" cy="45" r="2" fill="#1e1b4b" />
              <circle cx="57" cy="45" r="2" fill="#1e1b4b" />
            </g>
            <path d="M43 56c2.5 3 7.5 3 10 0" stroke="#1e1b4b" strokeWidth="2" fill="none" strokeLinecap="round" />
            <circle cx="35" cy="54" r="3" fill="#fb7185" opacity="0.5" />
            <circle cx="61" cy="54" r="3" fill="#fb7185" opacity="0.5" />
          </g>
          <circle cx="22" cy="58" r="5" fill="#c7d2fe" />
          <g className="sk-wave"><circle cx="76" cy="52" r="5" fill="#c7d2fe" /></g>
        </svg>
      </button>
      {say ? (
        <span role="status" className="absolute right-0 top-full z-10 mt-1 w-44 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#3730a3] shadow-lg">
          {say}
        </span>
      ) : null}
    </span>
  );
}

/** The doctor character: tap and it cheers. */
export function DoctorChar({ size = 92, className }: { size?: number; className?: string }) {
  const [cheer, setCheer] = useState(0);
  return (
    <button type="button" className={cn("sk-tap", className)} onClick={() => setCheer((n) => n + 1)} aria-label="Doctor character: tap to cheer">
      <svg key={cheer} viewBox="0 0 96 96" width={size} height={size} aria-hidden focusable="false" className={cheer ? "sk-cheer" : "sk-float"}>
        <circle cx="48" cy="48" r="46" fill="#ffe4ef" />
        <path d="M14 92c3-18 16-26 34-26s31 8 34 26z" fill="#fff" stroke="#e9c5d6" />
        <path d="M40 66l8 14 8-14" fill="#ffd0e2" />
        <path d="M34 72c0 10 6 12 10 12" stroke="#9d1450" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <circle cx="46" cy="84" r="3.4" fill="#9d1450" />
        <circle cx="48" cy="17" r="8" fill="#3b2418" />
        <ellipse cx="48" cy="42" rx="19" ry="21" fill="#f5d0b0" />
        <path d="M28 38c0-13 8-19 20-19s20 6 20 19c-6-7-13-10-20-10s-14 3-20 10z" fill="#3b2418" />
        <g className="sk-blink">
          <circle cx="41" cy="43" r="2.4" fill="#2b2b3a" />
          <circle cx="55" cy="43" r="2.4" fill="#2b2b3a" />
        </g>
        <path d="M41 51c3.5 4 10.5 4 14 0" stroke="#7a3b2e" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="35" cy="49" r="3" fill="#f4a3a3" opacity="0.5" />
        <circle cx="61" cy="49" r="3" fill="#f4a3a3" opacity="0.5" />
      </svg>
    </button>
  );
}

export function Flame({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden focusable="false">
      <path d="M16 2c1 6 8 9 8 18a8 8 0 0 1-16 0c0-4 2-6 3-8 1 3 3 3 3 1 0-3-1-6 2-11z" fill="#f97316" />
      <path d="M16 14c2 3 5 5 5 9a5 5 0 0 1-10 0c0-3 3-5 5-9z" fill="#fbbf24" />
      <g className="sk-blink">
        <circle cx="14" cy="23" r="1" fill="#7c2d12" />
        <circle cx="18.5" cy="23" r="1" fill="#7c2d12" />
      </g>
      <path d="M14.5 25.5c1 .9 2.5.9 3.5 0" stroke="#7c2d12" strokeWidth="0.9" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function GiftBox({ size = 110, open = false }: { size?: number; open?: boolean }) {
  return (
    <svg viewBox="0 0 96 96" width={size} height={size} aria-hidden focusable="false" className={cn(open ? "sk-lid-off" : "sk-wiggle")}>
      <rect x="16" y="40" width="64" height="44" rx="8" fill="#6366f1" />
      <rect x="44" y="40" width="8" height="44" fill="#fbbf24" />
      <g className="sk-lid">
        <rect x="12" y="28" width="72" height="16" rx="6" fill="#818cf8" />
        <rect x="44" y="28" width="8" height="16" fill="#fbbf24" />
        <path d="M48 28c-8-12-20-8-14-2 4 4 14 2 14 2zm0 0c8-12 20-8 14-2-4 4-14 2-14 2z" fill="#fbbf24" />
      </g>
      <g className="sk-blink">
        <circle cx="38" cy="62" r="3" fill="#fff" />
        <circle cx="58" cy="62" r="3" fill="#fff" />
      </g>
      <path d="M41 70c4 4 10 4 14 0" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
