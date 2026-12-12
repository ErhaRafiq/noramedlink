import { useRouter } from "expo-router";

import { NavCard, Screen, Text } from "@/components/ui";
import { useCycleOverview } from "@/features/cycle/queries";

/** The health area's front door: one card per kind of information. */
export function HealthHubScreen() {
  const router = useRouter();
  const cycle = useCycleOverview(); // only female patients get the entry; any error means no entry
  return (
    <Screen>
      <Text variant="heading" accessibilityRole="header">
        Health
      </Text>
      <NavCard
        icon="medkit-outline"
        title="Health record"
        description="Allergies, long-term conditions, diagnoses, family history"
        onPress={() => router.push("/health/record")}
      />
      <NavCard
        icon="body-outline"
        title="Weight, height and BMI"
        description="Add a reading and see your trend"
        onPress={() => router.push("/health/body")}
      />
      <NavCard
        icon="pulse-outline"
        title="Blood pressure and sugar"
        description="Your readings with charts"
        onPress={() => router.push("/health/vitals")}
      />
      <NavCard
        icon="analytics-outline"
        title="Health tracker"
        description="Log pressure, sugar and weight, see trends and gentle warnings"
        onPress={() => router.push("/health/tracker")}
      />
      {cycle.data?.available ? (
        <NavCard
          icon="flower-outline"
          title="Cycle tracking"
          description="Log your period and see estimates for the next one. Private to you"
          onPress={() => router.push("/health/cycle")}
        />
      ) : null}
      <NavCard
        icon="alarm-outline"
        title="Medicines and reminders"
        description="Today's doses and reminders on this phone"
        onPress={() => router.push("/health/medicines")}
      />
      <NavCard
        icon="document-text-outline"
        title="My prescriptions"
        description="What your doctors have prescribed"
        onPress={() => router.push("/health/prescriptions")}
      />
      <NavCard
        icon="key-outline"
        title="Share my record with a doctor"
        description="A one-time code for the doctor you are seeing"
        onPress={() => router.push("/health/share")}
      />
      <NavCard
        icon="person-circle-outline"
        title="My details"
        description="Contact details, blood group, emergency contact"
        onPress={() => router.push("/health/profile")}
      />
    </Screen>
  );
}
