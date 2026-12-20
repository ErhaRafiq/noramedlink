import { useRouter } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Button, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { BellIcon } from "@/features/notifications/BellIcon";
import { useTheme } from "@/hooks/use-theme";
import { useUser } from "@/session/session";
import { TEXT_SCALES, useTextScale } from "@/lib/text-scale";
import { NoraMark } from "./NoraMark";

/** Three "A"s that set the text size, as the website's control. */
function TextSizeToggle() {
  const colors = useTheme();
  const { id, setId } = useTextScale();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Text size"
      style={[styles.sizes, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      {TEXT_SCALES.map((s, i) => (
        <Pressable
          key={s.id}
          accessibilityRole="radio"
          accessibilityLabel={`${s.label} text`}
          accessibilityState={{ selected: id === s.id }}
          onPress={() => setId(s.id)}
          style={[styles.size, id === s.id && { backgroundColor: colors.primarySoft }]}
        >
          <Text
            style={{
              fontFamily: "Nunito_700Bold",
              fontSize: 13 + i * 3,
              color: id === s.id ? colors.primary : colors.textMuted,
            }}
          >
            A
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The website's top bar, at the top of the first screen of each tab: the logo and name, the text-size control, the bell, and the
 * rose "+ Book" button (patients). On a narrow phone the controls drop to a second row instead of squeezing.
 */
export function AppHeader() {
  const book = useUser().role === "patient";
  const router = useRouter();
  const { width } = useWindowDimensions();
  const narrow = width < 420;
  const controls = (
    <View style={styles.controls}>
      <TextSizeToggle />
      {book ? <Button title="+ Book" compact fullWidth={false} onPress={() => router.push("/doctors")} /> : null}
    </View>
  );
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.brand} accessible accessibilityLabel="Nora MedLink">
          <NoraMark size={40} />
          <Text variant="title" style={styles.name} numberOfLines={1}>
            Nora MedLink
          </Text>
        </View>
        {narrow ? <BellIcon /> : controls}
        {!narrow ? <BellIcon /> : null}
      </View>
      {narrow ? <View style={styles.row}>{controls}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.sm },
  brand: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, flexShrink: 1 },
  name: { fontSize: 18 },
  controls: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  sizes: { flexDirection: "row", borderWidth: 1, borderRadius: Radius.pill, padding: 2 },
  size: { width: 40, height: 40, borderRadius: Radius.pill, alignItems: "center", justifyContent: "center" },
});
