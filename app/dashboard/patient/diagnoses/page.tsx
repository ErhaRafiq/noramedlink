import type { Metadata } from "next";

import { SitePage } from "@/components/layout/SitePage";
import { DiagnosesView } from "@/components/patient/care/DiagnosesView";

export const metadata: Metadata = {
  title: "My diagnoses",
  description: "Diagnoses your doctors have shared with you, in plain words.",
};

export default function PatientDiagnosesPage() {
  return (
    <SitePage>
      <DiagnosesView />
    </SitePage>
  );
}
