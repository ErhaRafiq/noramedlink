import { useSyncExternalStore } from "react";

/** Optional tap sound and phone vibration. Both are OFF unless the person switches them on (Profile). */
export type FunPrefs = { sound: boolean; haptics: boolean };

export const FUN_PREFS_KEY = "nora-fun-fx";
const EVENT = "nora-fun-prefs";
const OFF: FunPrefs = { sound: false, haptics: false };
let cache: { raw: string | null; value: FunPrefs } = { raw: null, value: OFF };

export function readFunPrefs(): FunPrefs {
  if (typeof window === "undefined") return OFF;
  const raw = window.localStorage.getItem(FUN_PREFS_KEY);
  if (raw === cache.raw) return cache.value; // a stable object, so useSyncExternalStore does not loop
  let value = OFF;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<FunPrefs>) : {};
    value = { sound: parsed.sound === true, haptics: parsed.haptics === true };
  } catch {
    value = OFF;
  }
  cache = { raw, value };
  return value;
}

export function saveFunPrefs(next: FunPrefs) {
  window.localStorage.setItem(FUN_PREFS_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useFunPrefs(): FunPrefs {
  return useSyncExternalStore(subscribe, readFunPrefs, () => OFF);
}

let audio: AudioContext | null = null;
/** A very short soft "tick", only when the person turned sound on. */
export function playTap() {
  if (!readFunPrefs().sound) return;
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.05, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.08);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.09);
  } catch {
    /* no audio available: nothing to do */
  }
}

export function buzz() {
  if (readFunPrefs().haptics && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(15);
}
