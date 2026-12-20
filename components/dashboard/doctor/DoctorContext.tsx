"use client";

import { createContext, useContext } from "react";

import type { useDoctorDashboard } from "@/hooks/doctor/use-doctor-dashboard";
import type { AuthUser } from "@/lib/types";

export type DoctorContextValue = {
  user: AuthUser;
  dashboard: ReturnType<typeof useDoctorDashboard>;
};

export const DoctorContext = createContext<DoctorContextValue | null>(null);

/** The signed-in doctor and the dashboard data, shared by every page under /dashboard/doctor. */
export function useDoctor(): DoctorContextValue {
  const value = useContext(DoctorContext);
  if (!value) throw new Error("useDoctor must be used inside the doctor dashboard layout.");
  return value;
}
