import type { ReactNode } from "react";

import { DoctorFrame } from "@/components/dashboard/doctor/DoctorFrame";

export default function DoctorLayout({ children }: { children: ReactNode }) {
  return <DoctorFrame>{children}</DoctorFrame>;
}
