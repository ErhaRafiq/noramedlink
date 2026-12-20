import { StyleSheet, View } from "react-native";

import { Card, Chip, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { TEXT_SCALES, useTextScale } from "@/lib/text-scale";

/** Three steps of text size, kept on this phone. It adds to the phone's own setting. */
export function TextSizeCard() {
  const { id, setId } = useTextScale();
  return (
    <Card accessibilityLabel="Text size">
      <Text variant="label">Text size</Text>
      <View style={styles.row}>
        {TEXT_SCALES.map((s) => (
          <Chip key={s.id} label={s.label} selected={id === s.id} onPress={() => setId(s.id)} />
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: Spacing.sm, flexWrap: "wrap" } });
