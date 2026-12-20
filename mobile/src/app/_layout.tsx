import { useFonts } from "expo-font";
// The three weights the app uses, loaded one by one: importing from the package root would bundle all 18 Inter files (6 MB).
import { Nunito_400Regular } from "@expo-google-fonts/nunito/400Regular";
import { Nunito_600SemiBold } from "@expo-google-fonts/nunito/600SemiBold";
import { Nunito_700Bold } from "@expo-google-fonts/nunito/700Bold";
import { Poppins_600SemiBold } from "@expo-google-fonts/poppins/600SemiBold";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";
import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useColorScheme, View } from "react-native";

import { ConfigErrorScreen } from "@/components/feedback/StatusScreens";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Gate } from "@/components/Gate";
import { OfflineBanner } from "@/components/ui";
import { envResult } from "@/config/env";
import { Colors } from "@/constants/theme";
import { installGlobalErrorHandler } from "@/lib/report-error";
import { createQueryClient, wireQueryManagers } from "@/lib/query-client";
import { SessionProvider } from "@/session/session";

SplashScreen.preventAutoHideAsync();
installGlobalErrorHandler();

export default function RootLayout() {
  const dark = useColorScheme() === "dark";
  const palette = dark ? Colors.dark : Colors.light;
  const [fontsLoaded, fontsFailed] = useFonts({
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Poppins_600SemiBold,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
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
              <ErrorBoundary>
                <Gate />
              </ErrorBoundary>
            </View>
          </SessionProvider>
        </QueryClientProvider>
      )}
    </ThemeProvider>
  );
}
