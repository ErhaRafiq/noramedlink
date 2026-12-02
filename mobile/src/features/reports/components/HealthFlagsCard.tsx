import { Pressable, StyleSheet, View } from "react-native";

import { Alert, Badge, Card, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useRouter } from "expo-router";
import { useHealthFlags } from "../queries";

const PREVIEW = 3;

/**
 * What the fixed rules found in the patient's own reports, in everyday words. "Nothing found" never says the person is
 * healthy: it only says no rule raised an alert (AGENTS.md section 6).
 */
export function HealthFlagsCard({ compact = false }: { compact?: boolean }) {
  const query = useHealthFlags();
  const router = useRouter();
  const flags = query.data;

  return (
    <Card accessibilityLabel="Health flags">
      <Text variant="label">Health flags</Text>
      {query.isPending ? (
        <Skeleton height={20} width="60%" />
      ) : query.isError || !flags ? (
        <Text variant="small" tone="textMuted">
          Health flags could not be loaded.
        </Text>
      ) : flags.reports.length === 0 && flags.conditions_mentioned.length === 0 ? (
        <Text variant="small" tone="textMuted">
          No rule alerts in your reports. This does not mean everything is fine: only a doctor can say that.
        </Text>
      ) : (
        <View style={styles.list}>
          {flags.high_risk_reports > 0 ? (
            <Alert
              tone="error"
              title="Needs prompt attention"
            >{`${flags.high_risk_reports} report${flags.high_risk_reports === 1 ? "" : "s"} ${flags.high_risk_reports === 1 ? "has" : "have"} a high-risk alert. Contact your doctor soon. If you feel very unwell, call 1122.`}</Alert>
          ) : null}
          {(compact ? flags.reports.slice(0, 1) : flags.reports.slice(0, PREVIEW)).map((flag) => (
            <Pressable
              key={flag.report_id}
              accessibilityRole="button"
              accessibilityLabel={`${flag.report_title}: ${flag.messages[0] ?? ""}`}
              onPress={() => router.push(`/reports/${flag.report_id}`)}
              style={styles.flag}
            >
              <Badge
                label={flag.severity === "HIGH_RISK" ? "High risk" : "Caution"}
                tone={flag.severity === "HIGH_RISK" ? "danger" : "warning"}
              />
              <Text variant="small" style={styles.grow}>
                {flag.report_title}
              </Text>
              <Text variant="small" tone="textMuted">
                {flag.messages[0] ?? ""}
              </Text>
            </Pressable>
          ))}
          {!compact && flags.conditions_mentioned.length > 0 ? (
            <Text
              variant="small"
              tone="textMuted"
            >{`Mentioned in your reports: ${flags.conditions_mentioned.map((c) => c.plain).join(", ")}. The app does not diagnose; ask your doctor what these mean for you.`}</Text>
          ) : null}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.sm },
  flag: { gap: Spacing.xs, minHeight: 44, paddingVertical: Spacing.xs },
  grow: { flexShrink: 1 },
});
