import type { Metadata } from "next";
import Link from "next/link";

import { AuthLayout } from "@/components/auth/AuthLayout";
import { GuestOnly } from "@/components/auth/GuestOnly";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to your Nora MedLink account.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string; notice?: string }> }) {
  const { next, expired, notice } = await searchParams;
  return (
    <AuthLayout
      title="Sign in"
      description="Sign in to see your reports, vitals, medicines and appointments."
      switchPrompt={
        <>
          New to Nora MedLink?{" "}
          <Link href="/signup?role=patient" className="font-semibold text-brand-blue hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <GuestOnly>
        <LoginForm next={next} expired={expired === "1"} notice={notice} />
      </GuestOnly>
    </AuthLayout>
  );
}
