"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { ClinicLocation, ClinicLocationInput } from "@/lib/types";

/** The doctor's saved clinic (name, address, city and pin), and saving a new one. */
export function useClinicLocation() {
  const [location, setLocation] = useState<ClinicLocation | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    api
      .clinicLocation()
      .then((data) => current && setLocation(data))
      .catch((err: unknown) => current && setError(err instanceof Error ? err.message : "Unable to load your clinic location."));
    return () => {
      current = false;
    };
  }, []);

  const save = useCallback(async (input: ClinicLocationInput): Promise<string | null> => {
    setSaving(true);
    try {
      setLocation(await api.saveClinicLocation(input));
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : "The clinic location could not be saved.";
    } finally {
      setSaving(false);
    }
  }, []);

  return { location, error, saving, save };
}
