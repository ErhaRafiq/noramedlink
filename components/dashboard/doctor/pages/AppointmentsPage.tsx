"use client";

import { useRouter } from "next/navigation";

import { Skeleton } from "@/components/ui/skeleton";
import { DoctorAppointmentsCard } from "../DoctorAppointmentsCard";
import { WorkloadCard } from "../WorkloadCard";
import { useDoctor } from "../DoctorContext";
import { PageTitle } from "./PageTitle";

export function AppointmentsPage() {
  const router = useRouter();
  const { dashboard } = useDoctor();
  const { overview, isLoading } = dashboard;
  return (
    <>
      <PageTitle eyebrow="Schedule" title="Appointments" text="Upcoming first. Complete, mark as missed or cancel from here." />
      {isLoading || !overview ? (
        <div role="status" aria-label="Loading appointments" className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <>
          <DoctorAppointmentsCard
            appointments={overview.appointments}
            selectedPatientId={null}
            onSelect={(patientId) => router.push(`/dashboard/doctor/patients/${patientId}`)}
            changingId={dashboard.changingAppointmentId}
            onChange={(id, status) => void dashboard.changeAppointment(id, status)}
            onSetLink={dashboard.setMeetingLink}
          />
          <WorkloadCard appointments={overview.appointments} />
        </>
      )}
    </>
  );
}
