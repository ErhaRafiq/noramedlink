import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Badge, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { formatDay } from "@/features/health/format";
import { readingLabel, validationLabel } from "../labels";
import type { Report } from "../types";

/** One report in the list: its name, department and date, the two statuses in words, and the start of its summary. */
export function ReportListItem({ report }: { report: Report }) {
  const router = useRouter();
  const colors = useTheme();
  const validation = validationLabel(report.validation_status);
  const reading = readingLabel(report.ocr_status);
  const snippet = (report.patient_summary || report.summary || "").trim();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${report.title}. ${report.department_name}, ${formatDay(report.upload_date)}. ${validation.label}. ${reading.label}.`}
      onPress={() => router.push(`/reports/${report.id}`)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text variant="bodyMedium">{report.title}</Text>
      <Text variant="small" tone="textMuted">{`${report.department_name} · ${formatDay(report.upload_date)}`}</Text>
      <View style={styles.badges}>
        <Badge label={validation.label} tone={validation.tone} />
        {report.ocr_status.toUpperCase() !== "COMPLETED" ? <Badge label={reading.label} tone={reading.tone} /> : null}
      </View>
      {snippet ? (
        <Text variant="small" numberOfLines={2}>
          {snippet}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.lg, gap: Spacing.xs },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
});
