"use client";

import { useEffect } from "react";

import { buzz, playTap } from "@/lib/fun-prefs";

/** Buttons and tiles that get the neon tap: the shared buttons, plus anything marked data-fx. */
const TARGET = ".gradient-button, .primary-button, .secondary-button, [data-fx]";
/** Calm areas never get effects, even if a button inside them is a primary button. */
const CALM = "[data-calm], [role='alert'], dialog";

/**
 * One delegated listener (so no button needs editing): on press the target squishes and bounces back with a neon
 * glow, and a ring spreads from the exact tap point. Sound and vibration run only if switched on in Profile.
 * Skipped completely with prefers-reduced-motion. Call it once, near the root.
 */
export function useTapFx() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    function onDown(event: PointerEvent) {
      const el = (event.target as Element | null)?.closest<HTMLElement>(TARGET);
      if (!el || el.matches(":disabled, [aria-disabled='true']") || el.closest(CALM)) return;
      buzz();
      playTap();
      if (reduced.matches) return;

      const box = el.getBoundingClientRect();
      el.classList.add("fx-tap");
      let layer = el.querySelector<HTMLElement>(":scope > .fx-ripple-layer");
      if (!layer) {
        layer = document.createElement("span");
        layer.className = "fx-ripple-layer";
        layer.setAttribute("aria-hidden", "true");
        el.appendChild(layer);
      }
      const ring = document.createElement("span");
      ring.className = "fx-ripple";
      ring.style.setProperty("--fx-x", `${event.clientX - box.left}px`);
      ring.style.setProperty("--fx-y", `${event.clientY - box.top}px`);
      ring.style.setProperty("--fx-size", String(Math.max(6, Math.ceil(Math.max(box.width, box.height) / 8))));
      layer.appendChild(ring);
      window.setTimeout(() => ring.remove(), 450);

      el.classList.remove("fx-pressed");
      void el.offsetWidth; // restart the animation on a quick second tap
      el.classList.add("fx-pressed");
      window.setTimeout(() => el.classList.remove("fx-pressed"), 320);
    }
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
}
