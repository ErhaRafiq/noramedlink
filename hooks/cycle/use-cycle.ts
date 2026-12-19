"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { CycleLateChoice, CycleOverview } from "@/lib/types";

export type ActionResult = { ok: true; message?: string; data?: unknown } | { ok: false; message: string };

function messageOf(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** Whether the signed-in patient can use cycle tracking, and whether discreet mode is on (for the dashboard tile). Fails closed: no tile. */
export function useCycleAvailable(): { available: boolean; discreet: boolean } {
  const [state, setState] = useState({ available: false, discreet: false });
  useEffect(() => {
    let current = true;
    api
      .cycleOverview()
      .then((data) => {
        if (current) setState({ available: data.available, discreet: Boolean(data.settings?.discreet) });
      })
      .catch(() => {
        if (current) setState({ available: false, discreet: false });
      });
    return () => {
      current = false;
    };
  }, []);
  return state;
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
      return { ok: true, message, data: answer };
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
    addPeriod: (input: { start_date: string; end_date?: string | null; gap_flag?: string | null }) => run("period", () => api.addCyclePeriod(input)),
    changePeriod: (id: number, input: { start_date: string; end_date?: string | null }) => run("period", () => api.changeCyclePeriod(id, input)),
    removePeriod: (id: number) => run("period", () => api.removeCyclePeriod(id)),
    saveLog: (day: string, input: Parameters<typeof api.saveCycleLog>[1]) => run("log", () => api.saveCycleLog(day, input)),
    lateChoice: (choice: CycleLateChoice) => run("late", () => api.cycleLateChoice(choice)),
    deleteAll: () => run("delete", () => api.deleteAllCycleData()),
  };
}
