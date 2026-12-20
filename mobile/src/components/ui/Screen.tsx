import { createContext, useContext, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";

import { Sensitive } from "@/components/Sensitive";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { screenshotsAllowed } from "@/lib/screenshots";

/** Extra room at the bottom of every scrolling screen: the floating Help chat button must never cover the last item. */
export const BottomClearance = createContext(0);

type Props = {
  children: ReactNode;
  /** Scrolls when the content is taller than the screen (the default). */
  scroll?: boolean;
  /** Pull to refresh; pass the same props as RefreshControl. */
  refresh?: Pick<RefreshControlProps, "refreshing" | "onRefresh">;
  /** Edges that keep clear of the notch and bars. Tab screens leave the bottom to the tab bar. */
  edges?: Edge[];
  /** Centre the content vertically (sign-in, empty pages). */
  center?: boolean;
  /** Shows health or contact information: screenshots and screen recordings are blocked while it is open. */
  sensitive?: boolean;
};

export function Screen({
  children,
  scroll = true,
  refresh,
  edges = ["top", "left", "right"],
  center = false,
  sensitive = false,
}: Props) {
  const colors = useTheme();
  const clearance = useContext(BottomClearance);
  const content = [styles.content, center && styles.center, clearance > 0 && { paddingBottom: Spacing.lg + clearance }];
  return (
    <SafeAreaView edges={edges} style={[styles.fill, { backgroundColor: colors.background }]}>
      {sensitive && !screenshotsAllowed() ? <Sensitive /> : null}
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            refreshControl={
              refresh ? <RefreshControl {...refresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined
            }
          >
            {children}
          </ScrollView>
        ) : (
          <View style={content}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.lg, gap: Spacing.lg },
  center: { justifyContent: "center" },
});
