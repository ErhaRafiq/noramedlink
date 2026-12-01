import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from "@expo-google-fonts/inter";
import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useColorScheme, View } from "react-native";

import { ConfigErrorScreen } from "@/components/feedback/StatusScreens";
import { Gate } from "@/components/Gate";
import { OfflineBanner } from "@/components/ui";
import { envResult } from "@/config/env";
import { Colors } from "@/constants/theme";
import { createQueryClient, wireQueryManagers } from "@/lib/query-client";
import { SessionProvider } from "@/session/session";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const dark = useColorScheme() === "dark";
  const palette = dark ? Colors.dark : Colors.light;
  const [fontsLoaded, fontsFailed] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold });
  const [queryClient] = useState(createQueryClient);

  useEffect(() => wireQueryManagers(), []);
  useEffect(() => {
    if (fontsLoaded || fontsFailed) SplashScreen.hideAsync(); // a missing font must not keep the app on the splash screen
  }, [fontsLoaded, fontsFailed]);

  if (!fontsLoaded && !fontsFailed) return null;

  const base = dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      background: palette.background,
      card: palette.surface,
      text: palette.text,
      border: palette.border,
      primary: palette.primary,
    },
  };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={dark ? "light" : "dark"} />
      {!envResult.ok ? (
        <ConfigErrorScreen problem={envResult.problem} />
      ) : (
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <View style={{ flex: 1, backgroundColor: palette.background }}>
              <OfflineBanner />
              <Gate />
            </View>
          </SessionProvider>
        </QueryClientProvider>
      )}
    </ThemeProvider>
  );
}
