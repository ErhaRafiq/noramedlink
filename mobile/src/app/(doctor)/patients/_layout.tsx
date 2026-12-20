import { Stack } from "expo-router";

import { useTheme } from "@/hooks/use-theme";

/** The patients area: the list and code box, one patient's record, and writing a prescription. */
export default function PatientsLayout() {
  const colors = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: "Poppins_600SemiBold" },
        headerShadowVisible: false,
        headerBackTitle: "Back",
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]/index" options={{ title: "Patient record" }} />
      <Stack.Screen name="[id]/prescribe" options={{ title: "Prescribe" }} />
      <Stack.Screen name="[id]/diagnoses" options={{ title: "Diagnoses" }} />
      <Stack.Screen name="[id]/tests" options={{ title: "Suggested tests" }} />
    </Stack>
  );
}
