import type { Metadata } from "next";

import { VitalsTrackerView } from "@/components/patient/vitals/VitalsTrackerView";
import { SitePage } from "@/components/layout/SitePage";

export const metadata: Metadata = {
  title: "Health tracker",
  description: "Log blood pressure, blood sugar and weight, and see your trends. Advisory only, not a medical device.",
};

export default function PatientVitalsPage() {
  return (
    <SitePage>
      <VitalsTrackerView />
    </SitePage>
  );
}
