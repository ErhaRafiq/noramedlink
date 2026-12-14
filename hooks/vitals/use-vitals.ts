"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { Page, VitalReading, VitalReadingInput, VitalsKind, VitalsOverview, VitalsSettings, VitalsTrend } from "@/lib/types";

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

function messageOf(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

/** The tracker's overview with one action per button. `version` goes up after every change so charts reload. */
export function useVitals() {
  const [overview, setOverview] = useState<VitalsOverview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [loadCount, setLoadCount] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .vitalsOverview()
      .then((data) => {
        if (!current) return;
        setOverview(data);
        setError("");
      })
      .catch((err: unknown) => {
        if (current) setError(messageOf(err, "The health tracker could not be loaded."));
      });
    return () => {
      current = false;
    };
  }, [loadCount]);

  const run = useCallback(async (name: string, request: () => Promise<unknown>): Promise<ActionResult> => {
    setBusy(name);
    try {
      const answer = await request();
      if (answer && typeof answer === "object" && "bp" in answer && "weight" in answer) setOverview(answer as VitalsOverview);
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
    addReading: (input: VitalReadingInput) => run("reading", () => api.addVitalReading(input)),
    removeReading: (id: number) => run("remove", () => api.removeVitalReading(id)),
    addWeight: (kg: number) => run("weight", () => api.addBodyMeasurement({ weight: kg, weight_unit: "kg" })),
    saveSettings: (input: VitalsSettings) => run("settings", () => api.saveVitalsSettings(input)),
    deleteAll: () => run("delete", () => api.deleteAllVitalsData()),
  };
}

/** The trend (points and statistics) of one tracker over 7, 30 or 90 days. Reloads when `version` changes. */
export function useVitalsTrend(kind: VitalsKind, days: 7 | 30 | 90, version: number) {
  const [state, setState] = useState<{ key: string; trend: VitalsTrend | null; error: string }>({ key: "", trend: null, error: "" });
  const key = `${kind}:${days}:${version}`;

  useEffect(() => {
    let current = true;
    api
      .vitalsTrend(kind, days)
      .then((trend) => {
        if (current) setState({ key, trend, error: "" });
      })
      .catch((err: unknown) => {
        if (current) setState({ key, trend: null, error: messageOf(err, "The chart could not be loaded.") });
      });
    return () => {
      current = false;
    };
  }, [kind, days, key]);

  return { trend: state.key === key ? state.trend : null, error: state.key === key ? state.error : "", loading: state.key !== key };
}

/** The newest 20 readings of one tracker (earlier free-text entries are not in this list). */
export function useVitalReadings(kind: "bp" | "sugar", version: number) {
  const [state, setState] = useState<{ key: string; page: Page<VitalReading> | null; error: string }>({ key: "", page: null, error: "" });
  const key = `${kind}:${version}`;

  useEffect(() => {
    let current = true;
    api
      .vitalReadings(kind, { limit: 20 })
      .then((page) => {
        if (current) setState({ key, page, error: "" });
      })
      .catch((err: unknown) => {
        if (current) setState({ key, page: null, error: messageOf(err, "Your readings could not be loaded.") });
      });
    return () => {
      current = false;
    };
  }, [kind, key]);

  return { page: state.key === key ? state.page : null, error: state.key === key ? state.error : "", loading: state.key !== key };
}
