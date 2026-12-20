"use client";

import { useState } from "react";

import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

const SIZES = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-14 w-14 text-lg", xl: "h-28 w-28 text-3xl" } as const;

function initials(name: string) {
  const parts = name
    .replace(/\[[^\]]*\]/g, " ") // a "[DEMO]" tag is not part of the name
    .replace(/^\s*(dr\.?|mr\.?|mrs\.?|ms\.?)\s+/i, "")
    .split(/\s+/)
    .filter((p) => /\p{L}/u.test(p));
  if (!parts.length) return "?";
  const letter = (p: string) => (p.match(/\p{L}/u)?.[0] ?? "").toUpperCase();
  return letter(parts[0]) + (parts.length > 1 ? letter(parts[parts.length - 1]) : "");
}

/**
 * A person's picture, or their initials when there is none (or it cannot be loaded).
 * `src` is the `avatar_url` the API returns; the browser fetches it through the same-origin proxy.
 */
export function Avatar({
  name,
  src,
  size = "md",
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = Boolean(src) && failed !== src;
  return (
    <span
      className={cn(
        "inline-flex flex-shrink-0 select-none items-center justify-center overflow-hidden rounded-full bg-brand-blue/15 font-semibold text-brand-blue",
        SIZES[size],
        className,
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private, per-user picture served by the API
        <img src={api.uploadUrl(src as string)} alt={`Picture of ${name}`} className="h-full w-full object-cover" onError={() => setFailed(src ?? null)} />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
    </span>
  );
}
