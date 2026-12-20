"use client";

import { ArrowLeft } from "lucide-react";
import { useState } from "react";

import { PageContainer, PageHeader } from "@/components/layout/PageHeader";
import { ButtonLink } from "@/components/ui/button";
import { SkeletonCard } from "@/components/ui/skeleton";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { useProfile } from "@/hooks/profile/use-profile";
import { dashboardPathForRole } from "@/lib/auth";
import { EmailVerifyBanner } from "@/components/auth/EmailVerifyBanner";
import { AccountForm } from "./AccountForm";
import { Activity } from "./Activity";
import { AvatarCard } from "./AvatarCard";
import { AvailabilityEditor } from "./AvailabilityEditor";
import { CloseAccountCard } from "./CloseAccountCard";
import { ClinicLocationCard } from "./ClinicLocationCard";
import { DoctorForm } from "./DoctorForm";
import { FunEffectsCard } from "./FunEffectsCard";
import { HomeVisitSettings } from "./HomeVisitSettings";
import { PatientForm } from "./PatientForm";
import { SecurityCard } from "./SecurityCard";

/** "My profile" for every role: the account, plus the patient or doctor part. */
export function ProfileView() {
  const auth = useAuthGuard("any");
  if (auth.status === "error") return <ErrorState message={auth.message} onRetry={() => window.location.reload()} />;
  if (auth.status !== "ready") return <PageLoader message="Checking your session..." />;
  return <ProfileContent role={auth.user.role} />;
}

function ProfileContent({ role }: { role: "patient" | "doctor" | "admin" }) {
  const { profile, error, saving, retry, saveAccount, savePatient, saveDoctor } = useProfile();
  const [locationVersion, setLocationVersion] = useState(0);
  return (
    <PageContainer narrow>
      <PageHeader
        eyebrow="Account"
        title="My profile"
        description="Keep your details up to date. Only you can change them."
        actions={
          <ButtonLink href={dashboardPathForRole(role)} variant="secondary" size="sm" icon={<ArrowLeft className="h-4 w-4" />}>
            Back to dashboard
          </ButtonLink>
        }
      />
      {error ? (
        <ErrorState message={error} onRetry={retry} />
      ) : !profile ? (
        <div role="status" aria-label="Loading your profile" className="space-y-6">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={6} />
        </div>
      ) : (
        <div className="space-y-6">
          <EmailVerifyBanner verified={profile.account.email_verified} />
          <Activity profile={profile} />
          <AvatarCard name={profile.account.full_name} />
          <AccountForm key={`a-${profile.account.full_name}-${profile.account.phone}`} account={profile.account} saving={saving === "account"} onSave={saveAccount} />
          {profile.patient ? <PatientForm patient={profile.patient} saving={saving === "patient"} onSave={savePatient} /> : null}
          {profile.doctor ? <DoctorForm key={`dr-${profile.doctor.hospital_name}-${profile.doctor.city ?? ""}`} doctor={profile.doctor} saving={saving === "doctor"} onSave={saveDoctor} /> : null}
          {profile.doctor ? <AvailabilityEditor /> : null}
          {profile.doctor ? <ClinicLocationCard onSaved={() => { retry(); setLocationVersion((v) => v + 1); }} /> : null}
          {profile.doctor ? <HomeVisitSettings key={`hv-${locationVersion}`} /> : null}
          <FunEffectsCard />
          <SecurityCard email={profile.account.email} />
          {role === "admin" ? null : <CloseAccountCard />}
        </div>
      )}
    </PageContainer>
  );
}
