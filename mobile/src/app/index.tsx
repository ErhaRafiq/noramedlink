import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { envResult } from "@/config/env";
import { FontSize, Fonts, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { checkBackend, type BackendStatus } from "@/lib/health";

/** Phase 1 start screen: proves the app, its fonts, its theme and its connection to the backend all work. */
export default function StartScreen() {
  const colors = useTheme();
  const [status, setStatus] = useState<BackendStatus | "checking">("checking");

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!envResult.ok) return;
    let live = true;
    checkBackend(envResult.env.apiUrl).then((next) => live && setStatus(next));
    return () => {
      live = false;
    };
  }, [attempt]);

  function check() {
    setStatus("checking");
    setAttempt((n) => n + 1);
  }

  const result = status === "checking" ? null : status;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.brand}>
        <View style={[styles.mark, { backgroundColor: colors.primary }]} accessibilityElementsHidden>
          <View style={[styles.bar, styles.vertical]} />
          <View style={[styles.bar, styles.horizontal]} />
        </View>
        <Text style={[styles.name, { color: colors.text }]}>Nora MedLink</Text>
        <Text style={[styles.tagline, { color: colors.textMuted }]}>Your health records, in one place.</Text>
      </View>

      <View
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        accessibilityRole="summary"
      >
        <Text style={[styles.cardTitle, { color: colors.text }]}>Connection</Text>
        {!envResult.ok ? (
          <Text style={[styles.body, { color: colors.danger }]}>{envResult.problem}</Text>
        ) : (
          <>
            <Text style={[styles.body, { color: colors.textMuted }]} selectable>
              {envResult.env.apiUrl}
            </Text>
            {status === "checking" ? (
              <View style={styles.row} accessibilityRole="progressbar" accessibilityLabel="Checking the server">
                <ActivityIndicator color={colors.primary} />
                <Text style={[styles.body, { color: colors.textMuted }]}>Checking the server…</Text>
              </View>
            ) : result?.reachable ? (
              <Text style={[styles.body, { color: colors.success }]}>Connected to {result.service}.</Text>
            ) : (
              <>
                <Text style={[styles.body, { color: colors.danger }]} accessibilityRole="alert">
                  {result?.reachable === false ? result.reason : ""}
                </Text>
                <Pressable
                  onPress={check}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.button,
                    { backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: colors.onPrimary }]}>Try again</Text>
                </Pressable>
              </>
            )}
          </>
        )}
      </View>

      <Text style={[styles.note, { color: colors.textMuted }]}>
        Nora MedLink is an academic prototype and not an emergency service. In an emergency call 1122.
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: Spacing.xl, justifyContent: "center", gap: Spacing.xl },
  brand: { alignItems: "center", gap: Spacing.sm },
  mark: { width: 64, height: 64, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  bar: { position: "absolute", backgroundColor: "#FFFFFF", borderRadius: 4 },
  vertical: { width: 12, height: 34 },
  horizontal: { width: 34, height: 12 },
  name: { fontFamily: Fonts.semibold, fontSize: FontSize.heading },
  tagline: { fontFamily: Fonts.regular, fontSize: FontSize.body },
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.lg, gap: Spacing.sm },
  cardTitle: { fontFamily: Fonts.medium, fontSize: FontSize.body },
  body: { fontFamily: Fonts.regular, fontSize: FontSize.small },
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  button: {
    alignSelf: "flex-start",
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    marginTop: Spacing.xs,
  },
  buttonText: { fontFamily: Fonts.medium, fontSize: FontSize.small },
  note: { fontFamily: Fonts.regular, fontSize: FontSize.caption, textAlign: "center" },
});
