import type { Metadata } from "next";

import { PatientRecordPrint } from "@/components/patient/print/PatientRecordPrint";

export const metadata: Metadata = { title: "My health record" };

export default function PatientPrintPage() {
  return <PatientRecordPrint />;
}
