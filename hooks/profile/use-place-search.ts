"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Place } from "@/lib/types";

const MIN_CHARS = 3;
const DEBOUNCE_MS = 400;

/**
 * Suggestions for what a doctor types, in Pakistan only. Waits 400 ms after the last key, needs 3 letters, and
 * cancels an older search when a newer one starts. The server keeps to one request a second to the provider.
 */
export function usePlaceSearch(query: string, enabled: boolean) {
  const text = useDebouncedValue(query.trim(), DEBOUNCE_MS);
  const [state, setState] = useState<{ key: string; results: Place[]; error: string }>({ key: "", results: [], error: "" });
  const active = enabled && text.length >= MIN_CHARS;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    api
      .searchPlaces(text, { signal: controller.signal })
      .then((results) => setState({ key: text, results, error: "" }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ key: text, results: [], error: err instanceof Error ? err.message : "The search did not work. Please try again." });
      });
    return () => controller.abort();
  }, [active, text]);

  const current = active && state.key === text;
  return {
    results: current ? state.results : [],
    error: current ? state.error : "",
    searching: active && state.key !== text,
    tooShort: query.trim().length > 0 && query.trim().length < MIN_CHARS,
  };
}
