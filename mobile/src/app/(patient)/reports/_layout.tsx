import { Stack } from "expo-router";

import { useTheme } from "@/hooks/use-theme";

/** The reports area: the list, then the upload form and each report, with a header and a back button. */
export default function ReportsLayout() {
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
      <Stack.Screen name="upload" options={{ title: "Upload a report" }} />
      <Stack.Screen name="[id]" options={{ title: "Report" }} />
    </Stack>
  );
}
