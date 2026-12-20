"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { MedicineStreak } from "@/lib/types";

/** The medicine streak (read-only). `version` changes when a dose is marked, so the streak is read again. */
export function useMedicineStreak(version: string) {
  const [streak, setStreak] = useState<MedicineStreak | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api
      .medicineStreak({ signal: controller.signal })
      .then(setStreak)
      .catch(() => {
        /* the streak is a bonus: if it cannot be read, the schedule still works */
      });
    return () => controller.abort();
  }, [version]);
  return streak;
}
