import type { Metadata } from "next";

import { SitePage } from "@/components/layout/SitePage";
import { TestsView } from "@/components/patient/care/TestsView";

export const metadata: Metadata = {
  title: "My tests",
  description: "Tests your doctors suggested, and where to upload the results.",
};

export default function PatientTestsPage() {
  return (
    <SitePage>
      <TestsView />
    </SitePage>
  );
}
