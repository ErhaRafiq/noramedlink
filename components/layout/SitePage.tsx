"use client";

import type { ReactNode } from "react";

import { LandingFooter } from "@/components/landing/LandingFooter";
import { useStoredSession } from "@/hooks/use-stored-session";
import { AppFrame } from "./AppFrame";
import { SiteHeader, type SiteLink } from "./SiteHeader";

/**
 * The frame for pages outside the dashboards. Signed-in people get the left sidebar (no top navigation bar);
 * visitors and the public pages (`publicView`) get the simple top bar.
 */
export function SitePage({ children, links, publicView = false }: { children: ReactNode; links?: SiteLink[]; publicView?: boolean }) {
  const { session } = useStoredSession();
  if (session && !publicView) return <AppFrame user={session.user}>{children}</AppFrame>;
  return (
    <div className="flex min-h-screen flex-col bg-surface-page print:min-h-0 print:bg-white">
      <SiteHeader links={links} publicView={publicView} />
      <main className="flex-1">{children}</main>
      <LandingFooter />
    </div>
  );
}
