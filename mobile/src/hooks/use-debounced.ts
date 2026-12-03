import { useEffect, useState } from "react";

/** The value, once it has stopped changing for `ms`, so the server is not asked on every letter typed. */
export function useDebounced<T>(value: T, ms = 400): T {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setHeld(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return held;
}
