"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { ClinicListing, ClinicPage } from "@/lib/types";

const PAGE_SIZE = 20;

type Meta = Omit<ClinicPage, "items">;
/** What the last answer was for (place, group and retry count), so a changed choice reads as "loading" until it arrives. */
type Answer = { key: string; items: ClinicListing[]; meta: Meta } | { key: string; error: string };

/**
 * The "real clinics near you" list for a place and an optional specialty group, 20 at a time, nearest first. Reading
 * only: nothing here is ever sent a request. The place is not kept by the server.
 */
export function useClinicDirectory(place: { latitude: number; longitude: number } | null) {
  const [specialty, setSpecialty] = useState<string | undefined>(undefined);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [more, setMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const latitude = place?.latitude;
  const longitude = place?.longitude;
  const key = latitude === undefined || longitude === undefined ? "" : `${latitude},${longitude},${specialty ?? ""},${attempt}`;

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return;
    let live = true;
    api
      .clinicsNear({ latitude, longitude }, { specialty, limit: PAGE_SIZE, offset: 0 })
      .then((page) => {
        if (!live) return;
        const { items, ...meta } = page;
        setAnswer({ key, items, meta });
      })
      .catch((err: unknown) => {
        if (live) setAnswer({ key, error: err instanceof Error ? err.message : "The list of clinics could not be loaded." });
      });
    return () => {
      live = false;
    };
  }, [key, latitude, longitude, specialty]);

  const current = answer && answer.key === key ? answer : null;
  const ready = current && "items" in current ? current : null;

  const showMore = useCallback(async () => {
    if (latitude === undefined || longitude === undefined || more || !ready) return;
    setMore(true);
    setMoreError("");
    try {
      const page = await api.clinicsNear({ latitude, longitude }, { specialty, limit: PAGE_SIZE, offset: ready.items.length });
      setAnswer((previous) =>
        previous && previous.key === key && "items" in previous ? { ...previous, items: [...previous.items, ...page.items] } : previous,
      );
    } catch (err) {
      setMoreError(err instanceof Error ? err.message : "More clinics could not be loaded.");
    } finally {
      setMore(false);
    }
  }, [latitude, longitude, specialty, key, more, ready]);

  const status: "idle" | "loading" | "ready" | "error" = !key ? "idle" : !current ? "loading" : "error" in current ? "error" : "ready";

  return {
    items: ready?.items ?? [],
    meta: ready?.meta ?? null,
    status,
    error: current && "error" in current ? current.error : moreError,
    more,
    specialty,
    chooseSpecialty: (next: string | undefined) => setSpecialty(next),
    showMore,
    retry: () => setAttempt((n) => n + 1),
  };
}
