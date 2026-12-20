"use client";

import { useTapFx } from "@/hooks/use-tap-fx";

/** Mounts the neon tap effect once for the whole site. Renders nothing. */
export function TapFx() {
  useTapFx();
  return null;
}
