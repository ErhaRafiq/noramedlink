import { Stack } from "expo-router";

import { useTheme } from "@/hooks/use-theme";

/** The doctors area: the directory, a doctor, booking, my appointments and payments, each with a header and a back button. */
export default function DoctorsLayout() {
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
      <Stack.Screen name="[id]/index" options={{ title: "Doctor" }} />
      <Stack.Screen name="[id]/book" options={{ title: "Book an appointment" }} />
      <Stack.Screen name="my-appointments/index" options={{ title: "My appointments" }} />
      <Stack.Screen name="my-appointments/[id]/move" options={{ title: "Move your appointment" }} />
      <Stack.Screen name="my-appointments/[id]/rate" options={{ title: "Rate your visit" }} />
      <Stack.Screen name="payments/index" options={{ title: "Payments" }} />
      <Stack.Screen name="payments/pay" options={{ title: "Pay for your appointment" }} />
      <Stack.Screen name="payments/[id]" options={{ title: "Receipt" }} />
      <Stack.Screen name="symptoms/index" options={{ title: "Recommend a specialist" }} />
      <Stack.Screen name="home-visits/index" options={{ title: "Home visits" }} />
      <Stack.Screen name="home-visits/request" options={{ title: "Ask for a home visit" }} />
      <Stack.Screen name="home-visits/[id]" options={{ title: "Home visit" }} />
    </Stack>
  );
}
