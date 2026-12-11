"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { CycleOverview } from "@/lib/types";

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

function messageOf(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** Just whether the signed-in patient can use cycle tracking (for the dashboard tile). Fails closed: no tile. */
export function useCycleAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let current = true;
    api
      .cycleOverview()
      .then((data) => {
        if (current) setAvailable(data.available);
      })
      .catch(() => {
        if (current) setAvailable(false);
      });
    return () => {
      current = false;
    };
  }, []);
  return available;
}

/** The cycle page's overview with one action per button. Every action returns the new overview. */
export function useCycle() {
  const [overview, setOverview] = useState<CycleOverview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** Bumped after every change so the calendar and history reload. */
  const [version, setVersion] = useState(0);
  const [loadCount, setLoadCount] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .cycleOverview()
      .then((data) => {
        if (!current) return;
        setOverview(data);
        setError("");
      })
      .catch((err: unknown) => {
        if (current) setError(messageOf(err, "Cycle tracking could not be loaded."));
      });
    return () => {
      current = false;
    };
  }, [loadCount]);

  const run = useCallback(async (name: string, request: () => Promise<CycleOverview | { message: string } | unknown>): Promise<ActionResult> => {
    setBusy(name);
    try {
      const answer = await request();
      if (answer && typeof answer === "object" && "available" in answer) setOverview(answer as CycleOverview);
      else setLoadCount((n) => n + 1);
      setVersion((n) => n + 1);
      const message = answer && typeof answer === "object" && "message" in answer ? String((answer as { message: unknown }).message) : undefined;
      return { ok: true, message };
    } catch (err) {
      return { ok: false, message: messageOf(err, "That did not work. Please try again.") };
    } finally {
      setBusy(null);
    }
  }, []);

  return {
    overview,
    error,
    busy,
    version,
    retry: () => setLoadCount((n) => n + 1),
    reload: () => setLoadCount((n) => n + 1),
    setUp: (input: Parameters<typeof api.saveCycleSettings>[0]) => run("settings", () => api.saveCycleSettings(input)),
    startToday: () => run("start", () => api.startPeriodToday()),
    endToday: () => run("end", () => api.endPeriodToday()),
    addPeriod: (input: { start_date: string; end_date?: string | null }) => run("period", () => api.addCyclePeriod(input)),
    changePeriod: (id: number, input: { start_date: string; end_date?: string | null }) => run("period", () => api.changeCyclePeriod(id, input)),
    removePeriod: (id: number) => run("period", () => api.removeCyclePeriod(id)),
    saveLog: (day: string, input: Parameters<typeof api.saveCycleLog>[1]) => run("log", () => api.saveCycleLog(day, input)),
    deleteAll: () => run("delete", () => api.deleteAllCycleData()),
  };
}
