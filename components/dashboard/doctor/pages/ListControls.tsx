"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";

/** Shows a list a page at a time: the items so far, and a "Show more" button while there are more. */
export function usePaged<T>(items: T[], size = 10) {
  const [count, setCount] = useState(size);
  return {
    visible: items.slice(0, count),
    hasMore: items.length > count,
    remaining: Math.max(0, items.length - count),
    showMore: () => setCount((c) => c + size),
    reset: () => setCount(size),
  };
}

export function ShowMore({ hasMore, remaining, onClick }: { hasMore: boolean; remaining: number; onClick: () => void }) {
  if (!hasMore) return null;
  return (
    <div className="mt-4 flex justify-center">
      <Button variant="secondary" size="sm" onClick={onClick}>
        Show more ({remaining} left)
      </Button>
    </div>
  );
}
