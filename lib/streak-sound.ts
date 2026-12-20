import { readFunPrefs } from "@/lib/fun-prefs";

/** Short, quiet Web Audio sounds for the visit-streak screens. Silent unless the person switched sound on (Profile). */
let audio: AudioContext | null = null;

function tone(freq: number, start: number, length: number, volume = 0.05) {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audio.currentTime + start);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + start + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(audio.currentTime + start);
  osc.stop(audio.currentTime + start + length + 0.02);
}

function play(notes: Array<[number, number, number]>) {
  if (typeof window === "undefined" || !readFunPrefs().sound) return;
  try {
    audio ??= new AudioContext();
    for (const [freq, start, length] of notes) tone(freq, start, length);
  } catch {
    /* no audio available */
  }
}

export const sounds = {
  blip: () => play([[520, 0, 0.07]]),
  coin: () => play([[880, 0, 0.08], [1320, 0.08, 0.16]]),
  jingle: () => play([[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.36, 0.3]]),
};
