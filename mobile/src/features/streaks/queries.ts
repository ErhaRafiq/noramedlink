import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApi } from "@/session/session";
import { streaksApi } from "./api";
import type { Award } from "./types";

export const streakKeys = { patient: ["streaks", "patient"] as const, doctor: ["streaks", "doctor"] as const };

export function usePatientStreaks() {
  const api = useApi();
  return useQuery({
    queryKey: streakKeys.patient,
    queryFn: ({ signal }) => streaksApi.patient(api, signal),
    staleTime: 15_000,
  });
}

export function useDoctorStreaks() {
  const api = useApi();
  return useQuery({
    queryKey: streakKeys.doctor,
    queryFn: ({ signal }) => streaksApi.doctor(api, signal),
    staleTime: 15_000,
  });
}

/** One of the award-paying actions; the answer (points, level-up, badges) goes to the celebration. */
export function useAward(
  kind: "checkIn" | "start" | "complete",
  side: "patient" | "doctor",
  onAward: (award: Award, id: number) => void,
) {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => streaksApi[kind](api, id),
    onSuccess: async (award, id) => {
      onAward(award, id);
      await client.invalidateQueries({ queryKey: side === "patient" ? streakKeys.patient : streakKeys.doctor });
      await client.invalidateQueries({ queryKey: ["care", "appointments"] });
    },
  });
}

export function useLeaderboardSetting() {
  const api = useApi();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (show: boolean) => streaksApi.leaderboard(api, show),
    onSuccess: () => client.invalidateQueries({ queryKey: streakKeys.doctor }),
  });
}
