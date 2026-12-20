"use client";

import { useCallback, useEffect, useState } from "react";

import { api, ApiError } from "@/lib/api";
import type { DoctorStreaks, PatientStreaks } from "@/lib/types";

type State<T> = { data: T | null; error: string | null; loading: boolean };

function useSummary<T>(load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    load()
      .then((data) => live && setState({ data, error: null, loading: false }))
      .catch((caught) => live && setState((s) => ({ ...s, error: caught instanceof ApiError ? caught.message : "We could not load this.", loading: false })));
    return () => {
      live = false;
    };
  }, [load, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

const patientLoad = () => api.patientStreaks();
const doctorLoad = () => api.doctorStreaks();
export const usePatientStreaks = () => useSummary<PatientStreaks>(patientLoad);
export const useDoctorStreaks = () => useSummary<DoctorStreaks>(doctorLoad);
