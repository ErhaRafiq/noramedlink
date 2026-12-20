"use client";

import { DiagnosesCard } from "@/components/dashboard/doctor/care/DiagnosesCard";
import { TestsCard } from "@/components/dashboard/doctor/care/TestsCard";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { BodyMeasurementsCard } from "../BodyMeasurementsCard";
import { ClinicalSummaryCard } from "../clinical-summary/ClinicalSummaryCard";
import { ConsultCard } from "../consult/ConsultCard";
import { CycleSummaryCard } from "../CycleSummaryCard";
import { HealthRecordCard } from "../HealthRecordCard";
import { PrescribeCard } from "../prescribe/PrescribeCard";
import { VitalsSummaryCard } from "../VitalsSummaryCard";
import { LatestVitals, PatientHeader, PatientMedicinesList, PatientReportsList } from "../sections";
import { useDoctor } from "../DoctorContext";
import { PageTitle } from "./PageTitle";

// Only tabs that have something behind them: notes is added when that feature exists.
export const PATIENT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "vitals", label: "Vitals" },
  { id: "medicines", label: "Medicines" },
  { id: "reports", label: "Reports" },
  { id: "consultation", label: "Consultation" },
  { id: "diagnoses", label: "Diagnoses" },
  { id: "tests", label: "Tests" },
] as const;
type TabId = (typeof PATIENT_TABS)[number]["id"];

/** One patient's file. The tab is part of the address; only the open tab renders. */
export function PatientPage() {
  const router = useRouter();
  const params = useParams<{ id: string; tab?: string[] }>();
  const patientId = Number(params.id);
  const wanted = params.tab?.[0] ?? "overview";
  const tab: TabId = PATIENT_TABS.some((t) => t.id === wanted) ? (wanted as TabId) : "overview";
  const { user, dashboard } = useDoctor();
  const { overview, isLoading } = dashboard;

  if (isLoading || !overview) {
    return (
      <div role="status" aria-label="Loading the patient file" className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const patient = overview.patients.find((p) => p.id === patientId) ?? null;
  if (!patient) {
    const name =
      overview.appointments.find((a) => a.userId === patientId)?.patientName ?? overview.emergencyBookings.find((b) => b.userId === patientId)?.patientName ?? null;
    return (
      <>
        <PageTitle eyebrow="Patient file" title={name ?? "Patient not found"} />
        <Alert tone="info" title="No access to this patient's records">
          {name
            ? `Ask ${name} to generate a one-time code on their dashboard and enter it under My patients.`
            : "This patient has not given you access, or the consultation was ended."}
        </Alert>
        <ButtonLink href="/dashboard/doctor/patients" variant="secondary" size="sm">
          Back to my patients
        </ButtonLink>
      </>
    );
  }

  const base = `/dashboard/doctor/patients/${patient.id}`;
  const reports = overview.medicalRecords.filter((r) => r.userId === patient.id);
  const medicines = overview.medications.filter((m) => m.userId === patient.id);

  return (
    <>
      <PatientHeader
        patient={patient}
        isEnding={dashboard.endingPatientId === patient.id}
        onEndAccess={(id) => void dashboard.endAccess(id).then((ok) => ok && router.push("/dashboard/doctor/patients"))}
      />
      <nav aria-label="Patient sections" className="-mt-2 flex gap-2 overflow-x-auto pb-1">
        {PATIENT_TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "overview" ? base : `${base}/${t.id}`}
            aria-current={t.id === tab ? "page" : undefined}
            className={cn(
              "inline-flex min-h-[44px] flex-shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors",
              t.id === tab ? "border-brand-blue bg-blue-50 text-brand-blue" : "border-line bg-white text-slate-600 hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "overview" ? (
        <>
          <LatestVitals patient={patient} />
          <ClinicalSummaryCard key={patient.id} patientId={patient.id} patientName={patient.name} />
        </>
      ) : null}
      {tab === "vitals" ? (
        <>
          <BodyMeasurementsCard key={`bm-${patient.id}`} patientId={patient.id} patientName={patient.name} doctorName={user.full_name} />
          <VitalsSummaryCard key={`vs-${patient.id}`} patientId={patient.id} patientName={patient.name} />
          <CycleSummaryCard key={`cy-${patient.id}`} patientId={patient.id} patientName={patient.name} />
        </>
      ) : null}
      {tab === "medicines" ? (
        <>
          <PatientMedicinesList medicines={medicines} />
          <PrescribeCard key={`rx-${patient.id}`} patientId={patient.id} patientName={patient.name} doctorId={user.id} doctorName={user.full_name} />
        </>
      ) : null}
      {tab === "reports" ? (
        <>
          <PatientReportsList reports={reports} />
          <HealthRecordCard key={`hr-${patient.id}`} patientId={patient.id} patientName={patient.name} />
        </>
      ) : null}
      {tab === "diagnoses" ? <DiagnosesCard key={`dx-${patient.id}`} patientId={patient.id} patientName={patient.name} doctorId={user.id} /> : null}
      {tab === "tests" ? <TestsCard key={`ts-${patient.id}`} patientId={patient.id} patientName={patient.name} /> : null}
      {tab === "consultation" ? <ConsultCard key={`co-${patient.id}`} patientId={patient.id} patientName={patient.name} /> : null}
    </>
  );
}
