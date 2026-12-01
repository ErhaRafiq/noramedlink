import { EmptyState, Screen, Text } from "@/components/ui";

/** A tab whose content arrives in a later phase of docs/mobile-plan.md. */
export function PlaceholderScreen({ title, coming }: { title: string; coming: string }) {
  return (
    <Screen>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      <EmptyState icon="construct-outline" title="Coming soon" description={coming} />
    </Screen>
  );
}
