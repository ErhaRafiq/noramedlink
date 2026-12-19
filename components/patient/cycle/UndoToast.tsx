"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type UndoState = { message: string; undo?: () => void } | null;

/** One message at the bottom of the screen, with an Undo button when there is something to take back. */
export function useUndoToast(durationMs = 7000) {
  const [state, setState] = useState<UndoState>(null);
  const timer = useRef<number | null>(null);
  const clear = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setState(null);
  }, []);
  const show = useCallback(
    (message: string, undo?: () => void) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      setState({ message, undo });
      timer.current = window.setTimeout(clear, durationMs);
    },
    [clear, durationMs],
  );
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  return { state, show, clear };
}

export function UndoToast({ state, onClear }: { state: UndoState; onClear: () => void }) {
  if (!state) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-full px-5 py-3 text-sm font-bold text-white shadow-xl" style={{ background: "#3b1f3a" }}>
      <span className="min-w-0 truncate">{state.message}</span>
      {state.undo ? (
        <button
          type="button"
          className="flex-shrink-0 rounded-full bg-white/15 px-3 py-1 font-extrabold hover:bg-white/25"
          onClick={() => {
            state.undo?.();
            onClear();
          }}
        >
          Undo
        </button>
      ) : null}
    </div>
  );
}
