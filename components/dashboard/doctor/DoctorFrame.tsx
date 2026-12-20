"use client";

import { useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { EmailVerifyBanner } from "@/components/auth/EmailVerifyBanner";
import { DoctorShell } from "@/components/layout/DoctorShell";
import { Alert } from "@/components/ui/alert";
import { ErrorState, PageLoader } from "@/components/ui/spinner";
import { useAuthGuard } from "@/hooks/use-auth-guard";
import { useDoctorDashboard } from "@/hooks/doctor/use-doctor-dashboard";
import { signOut as endSession } from "@/lib/auth";
import { DoctorContext } from "./DoctorContext";
import { HoursBanner } from "./HoursBanner";

const VERIFIED_STATUSES = ["approved", "verified"];

/** Layout of every page under /dashboard/doctor: the sign-in check, the shared data, the shell and the notices. */
export function DoctorFrame({ children }: { children: ReactNode }) {
  const router = useRouter();
  const auth = useAuthGuard("doctor");
  const dashboard = useDoctorDashboard(auth.status === "ready");
  const { profile, overview, notice } = dashboard;
  const patients = useMemo(() => (overview?.patients ?? []).map((p) => ({ id: p.id, name: p.name })), [overview]);

  if (auth.status === "error") return <ErrorState message={auth.message} onRetry={() => window.location.reload()} />;
  if (auth.status !== "ready") return <PageLoader message="Checking your session..." />;

  const doctorName = (profile?.full_name ?? overview?.doctor.name ?? auth.user.full_name ?? "").replace(/^dr\.?\s*/i, "");
  const verification = (profile?.verification_status ?? "").toLowerCase();
  const isVerified = VERIFIED_STATUSES.includes(verification);

  return (
    <DoctorContext.Provider value={{ user: auth.user, dashboard }}>
      <DoctorShell
        userName={doctorName ? `Dr. ${doctorName}` : "Doctor"}
        userMeta={profile?.email ?? auth.user.email}
        patients={patients}
        onSignOut={() => void endSession().then(() => router.replace("/login"))}
      >
        <EmailVerifyBanner verified={auth.user.is_email_verified} />
        <HoursBanner approved={isVerified} />
        {profile && !isVerified ? (
          <Alert tone="warning" title={verification === "rejected" ? "Verification rejected" : "Verification pending"}>
            Patients cannot find or book you until an administrator approves your registration.
          </Alert>
        ) : null}
        {notice ? <Alert tone={notice.tone === "success" ? "success" : "error"}>{notice.text}</Alert> : null}
        {children}
      </DoctorShell>
    </DoctorContext.Provider>
  );
}
