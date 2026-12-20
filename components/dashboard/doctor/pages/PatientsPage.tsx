"use client";

import { useRouter } from "next/navigation";

import { Skeleton } from "@/components/ui/skeleton";
import { ActivePatientsCard, UnlockCard } from "../sections";
import { useDoctor } from "../DoctorContext";
import { PageTitle } from "./PageTitle";

export function PatientsPage() {
  const router = useRouter();
  const { dashboard } = useDoctor();
  const { overview, isLoading } = dashboard;
  return (
    <>
      <PageTitle eyebrow="Patients" title="My patients" text="Patients who gave you access with a one-time code." />
      <UnlockCard
        isUnlocking={dashboard.isUnlocking}
        onUnlock={async (code) => {
          const id = await dashboard.unlock(code);
          if (id !== null) router.push(`/dashboard/doctor/patients/${id}`);
          return id !== null;
        }}
      />
      {isLoading || !overview ? (
        <div role="status" aria-label="Loading patients">
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <ActivePatientsCard patients={overview.patients} />
      )}
    </>
  );
}
