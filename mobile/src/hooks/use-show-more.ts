import { useState } from "react";

export const SHOW_STEP = 20;

/**
 * Long lists are drawn 20 at a time with a "Show more" button, so a phone is not asked to build hundreds of cards at once.
 * The count starts again at 20 whenever `resetKey` changes (a new search or filter).
 */
export function useShowMore(total: number, resetKey: string, step = SHOW_STEP) {
  const [state, setState] = useState({ key: resetKey, count: step });
  const count = state.key === resetKey ? state.count : step;
  return {
    count: Math.min(count, total),
    hasMore: count < total,
    remaining: Math.max(0, total - count),
    showMore: () => setState({ key: resetKey, count: count + step }),
  };
}
