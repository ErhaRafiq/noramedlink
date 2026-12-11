import type { Metadata } from "next";

import { CycleView } from "@/components/patient/cycle/CycleView";
import { SitePage } from "@/components/layout/SitePage";

export const metadata: Metadata = {
  title: "Cycle tracking",
  description: "A private period tracker with estimates for your next period. Advisory only, not a medical device.",
};

export default function PatientCyclePage() {
  return (
    <SitePage>
      <CycleView />
    </SitePage>
  );
}
