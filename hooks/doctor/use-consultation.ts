"use client";

import { useCallback, useEffect, useState } from "react";

import { api, ApiError } from "@/lib/api";
import type { ConsultAssessment, Consultation, ConsultationInput, ConsultHistory, ConsultRun } from "@/lib/types";

function message(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * One consultation for one patient: the history the record already holds, the symptoms the doctor types, the diagnosis
 * the doctor confirms and the medicine options for it. Every step is a request; nothing here creates a prescription.
 */
export function useConsultation(patientId: number) {
  const [history, setHistory] = useState<ConsultHistory | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [consultation, setConsultation] = useState<Consultation | null>(null);
  const [run, setRun] = useState<ConsultRun | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api
      .consultHistory(patientId)
      .then((data) => {
        if (current) {
          setHistory(data);
          setHistoryError(null);
        }
      })
      .catch((caught) => {
        if (current) setHistoryError(message(caught, "The history could not be loaded. Check the connection and try again."));
      });
    return () => {
      current = false;
    };
  }, [patientId, attempt]);

  const loadHistory = useCallback(() => {
    setHistory(null);
    setHistoryError(null);
    setAttempt((n) => n + 1);
  }, []);

  const act = useCallback(async <T,>(name: string, fallback: string, work: () => Promise<T>): Promise<T | null> => {
    setBusy(name);
    setError(null);
    try {
      return await work();
    } catch (caught) {
      setError(message(caught, fallback));
      return null;
    } finally {
      setBusy(null);
    }
  }, []);

  const submit = useCallback(
    async (input: ConsultationInput) => {
      const saved = await act("submit", "The symptoms could not be saved.", () =>
        consultation ? api.updateConsultation(patientId, consultation.id, input) : api.startConsultation(patientId, input),
      );
      if (saved) {
        setConsultation(saved);
        setRun(null); // new symptoms re-read the candidates: the options must be run again
      }
    },
    [act, consultation, patientId],
  );

  const decideDiagnosis = useCallback(
    async (diagnosisId: number, action: "confirm" | "reject") => {
      if (!consultation) return;
      const saved = await act(`dx-${diagnosisId}`, "The decision could not be saved.", () =>
        api.decideDiagnosis(patientId, consultation.id, diagnosisId, action),
      );
      if (saved) setConsultation(saved);
    },
    [act, consultation, patientId],
  );

  const addDiagnosis = useCallback(
    async (code: string) => {
      if (!consultation) return;
      const saved = await act("dx-add", "The diagnosis could not be added.", () => api.addDiagnosis(patientId, consultation.id, code));
      if (saved) setConsultation(saved);
    },
    [act, consultation, patientId],
  );

  const runOptions = useCallback(
    async (diagnosisId: number, assessment: ConsultAssessment) => {
      if (!consultation) return;
      const saved = await act("options", "The medicine options could not be loaded.", () =>
        api.runMedicineOptions(patientId, consultation.id, diagnosisId, assessment),
      );
      if (saved) setRun(saved);
    },
    [act, consultation, patientId],
  );

  const decideOption = useCallback(
    async (body: { group: string; decision: "select" | "reject"; reason?: string; confirmed: string[] }) => {
      if (!consultation || !run) return false;
      const saved = await act(`opt-${body.group}`, "The decision could not be saved.", () =>
        api.decideMedicineOption(patientId, consultation.id, run.id, body),
      );
      if (saved) setRun(saved);
      return saved !== null;
    },
    [act, consultation, patientId, run],
  );

  const startOver = useCallback(() => {
    setConsultation(null);
    setRun(null);
    setError(null);
  }, []);

  return { history, historyError, loadHistory, consultation, run, busy, error, submit, decideDiagnosis, addDiagnosis, runOptions, decideOption, startOver };
}
