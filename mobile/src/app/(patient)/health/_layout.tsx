import { Stack } from "expo-router";

import { useTheme } from "@/hooks/use-theme";

/** The health area: a hub, then one screen per topic, each with its own header and a back button. */
export default function HealthLayout() {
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
      <Stack.Screen name="record" options={{ title: "Health record" }} />
      <Stack.Screen name="body" options={{ title: "Weight, height and BMI" }} />
      <Stack.Screen name="vitals" options={{ title: "Blood pressure and sugar" }} />
      <Stack.Screen name="tracker" options={{ title: "Health tracker" }} />
      <Stack.Screen name="medicines" options={{ title: "Medicines and reminders" }} />
      <Stack.Screen name="cycle" options={{ title: "Cycle tracking" }} />
      <Stack.Screen name="profile" options={{ title: "My details" }} />
      <Stack.Screen name="share" options={{ title: "Share my record" }} />
      <Stack.Screen name="diagnoses" options={{ title: "My diagnoses" }} />
      <Stack.Screen name="tests" options={{ title: "My tests" }} />
      <Stack.Screen name="access" options={{ title: "Who saw my record" }} />
      <Stack.Screen name="export" options={{ title: "Share or print my record" }} />
      <Stack.Screen name="prescriptions" options={{ title: "My prescriptions" }} />
    </Stack>
  );
}
