import type { Metadata } from "next";

import { SitePage } from "@/components/layout/SitePage";
import { PrivacyPolicy } from "@/components/legal/PrivacyPolicy";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Nora MedLink keeps, who can see it, and which services receive some of it.",
};

export default function PrivacyPage() {
  return (
    <SitePage publicView>
      <PrivacyPolicy />
    </SitePage>
  );
}
