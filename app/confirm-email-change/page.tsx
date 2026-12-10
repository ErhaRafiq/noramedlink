import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { ConfirmEmailChange } from "@/components/auth/ConfirmEmailChange";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Confirm your new email",
  description: "Confirm the new sign-in email of your Nora MedLink account.",
};

export default function ConfirmEmailChangePage() {
  return (
    <AuthLayout title="Confirm your new email" description="One moment while we check your link." switchPrompt={<span>Until you confirm, your old email keeps working.</span>}>
      {/* ConfirmEmailChange reads ?token= from the URL, which needs a Suspense boundary. */}
      <Suspense fallback={<Skeleton className="h-12 w-full" />}>
        <ConfirmEmailChange />
      </Suspense>
    </AuthLayout>
  );
}
