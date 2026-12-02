import type { ReactNode } from "react";

import { EmptyState, Screen, Text } from "@/components/ui";

/** A tab whose content arrives in a later phase of docs/mobile-plan.md. */
export function PlaceholderScreen({
  title,
  coming,
  children,
}: {
  title: string;
  coming: string;
  children?: ReactNode;
}) {
  return (
    <Screen>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {children}
      <EmptyState icon="construct-outline" title="Coming soon" description={coming} />
    </Screen>
  );
}
