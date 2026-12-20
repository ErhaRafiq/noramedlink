import { useRouter } from "expo-router";

import { MenuGroup, Screen, ScreenHeader, Section } from "@/components/ui";
import { useCycleOverview } from "@/features/cycle/queries";
import { useCareSummary } from "@/features/diagnoses/queries";
import { BellIcon } from "@/features/notifications/BellIcon";

/** The health area's front door: a few titled groups instead of one long list of cards. */
export function HealthHubScreen() {
  const router = useRouter();
  const cycle = useCycleOverview(); // only female patients get the entry; any error means no entry
  const care = useCareSummary().data;
  const go = (path: string) => () => router.push(path as never);
  return (
    <Screen>
      <ScreenHeader
        title="Health"
        subtitle="Your record, your numbers and what your doctors shared."
        trailing={<BellIcon />}
      />

      <Section title="My record">
        <MenuGroup
          items={[
            {
              icon: "medkit-outline",
              title: "Health record",
              description: "Allergies, conditions, family history",
              onPress: go("/health/record"),
            },
            {
              icon: "clipboard-outline",
              title: "My diagnoses",
              description: "What your doctors wrote for you",
              badge: care && care.new_diagnoses > 0 ? `${care.new_diagnoses} new` : undefined,
              onPress: go("/health/diagnoses"),
            },
            {
              icon: "flask-outline",
              title: "My tests",
              description: "Tests your doctors suggested",
              badge: care && care.tests_to_do > 0 ? `${care.tests_to_do} to do` : undefined,
              onPress: go("/health/tests"),
            },
            {
              icon: "document-text-outline",
              title: "My prescriptions",
              description: "What your doctors prescribed",
              onPress: go("/health/prescriptions"),
            },
          ]}
        />
      </Section>

      <Section title="Track my health">
        <MenuGroup
          items={[
            {
              icon: "analytics-outline",
              title: "Health tracker",
              description: "Pressure, sugar and weight with trends",
              onPress: go("/health/tracker"),
            },
            {
              icon: "pulse-outline",
              title: "Blood pressure and sugar",
              description: "Your readings with charts",
              onPress: go("/health/vitals"),
            },
            {
              icon: "body-outline",
              title: "Weight, height and BMI",
              description: "Add a reading and see your trend",
              onPress: go("/health/body"),
            },
            {
              icon: "alarm-outline",
              title: "Medicines and reminders",
              description: "Today's doses and reminders",
              onPress: go("/health/medicines"),
            },
            ...(cycle.data?.available
              ? [
                  {
                    icon: "flower-outline" as const,
                    title: "Cycle tracking",
                    description: "Private to you",
                    onPress: go("/health/cycle"),
                  },
                ]
              : []),
          ]}
        />
      </Section>

      <Section title="Privacy and sharing">
        <MenuGroup
          items={[
            {
              icon: "key-outline",
              title: "Share with a doctor",
              description: "A one-time code for the doctor you are seeing",
              onPress: go("/health/share"),
            },
            {
              icon: "eye-outline",
              title: "Who saw my record",
              description: "Every time it was opened",
              onPress: go("/health/access"),
            },
            {
              icon: "share-outline",
              title: "Share or print my record",
              description: "A text copy you choose where to send",
              onPress: go("/health/export"),
            },
          ]}
        />
      </Section>

      <Section title="About me">
        <MenuGroup
          items={[
            {
              icon: "person-circle-outline",
              title: "My details",
              description: "Contact, blood group, emergency contact",
              onPress: go("/health/profile"),
            },
          ]}
        />
      </Section>
    </Screen>
  );
}
