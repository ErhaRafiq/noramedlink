import type { Metadata } from "next";

import { SitePage } from "@/components/layout/SitePage";
import { PatientStreaksView } from "@/components/streaks/PatientStreaksView";

export const metadata: Metadata = {
  title: "Appointments",
  description: "Your visit streak, care score and next appointment.",
};

export default function PatientAppointmentsPage() {
  return (
    <SitePage>
      <PatientStreaksView />
    </SitePage>
  );
}
