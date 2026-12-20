import { AppHeader } from "@/components/brand/AppHeader";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, Chip, EmptyState, Input, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { formatDay } from "@/features/health/format";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useOverview } from "../queries";

const RANK: Record<string, number> = { HIGH_RISK: 0, CAUTION: 1 };
const LABEL: Record<string, string> = { HIGH_RISK: "Needs attention", CAUTION: "Check", SAFE: "No flags" };

/** Reports from patients who gave this doctor access, the ones needing attention first. Open a patient to read one. */
export function ReportsToReviewScreen() {
  const router = useRouter();
  const overview = useOverview();
  const pull = usePullRefresh(() => overview.refetch());
  const [query, setQuery] = useState("");
  const [attention, setAttention] = useState(false);
  const reports = [...(overview.data?.medicalRecords ?? [])]
    .filter(
      (r) =>
        (!attention || r.validationStatus === "HIGH_RISK" || r.validationStatus === "CAUTION") &&
        `${r.title} ${r.patientName}`.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        (RANK[a.validationStatus ?? ""] ?? 2) - (RANK[b.validationStatus ?? ""] ?? 2) ||
        +new Date(b.createdAt) - +new Date(a.createdAt),
    );

  return (
    <Screen sensitive refresh={pull}>
      <AppHeader />
      <Text variant="heading" accessibilityRole="header">
        Reports to review
      </Text>
      <Input label="Search reports or patients" value={query} onChangeText={setQuery} autoCapitalize="none" />
      <View style={styles.row}>
        <Chip label="All" selected={!attention} onPress={() => setAttention(false)} />
        <Chip label="Needs attention" selected={attention} onPress={() => setAttention(true)} />
      </View>
      {overview.isPending ? (
        <Skeleton height={100} />
      ) : overview.isError && !overview.data ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(overview.error, "Reports could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => overview.refetch()} />
        </View>
      ) : reports.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title="No reports to show"
          description="Reports from patients who gave you access appear here."
        />
      ) : (
        reports.slice(0, 40).map((r) => (
          <Card key={r.id} accessibilityLabel={`${r.title} for ${r.patientName}`}>
            <Badge
              label={LABEL[r.validationStatus ?? "SAFE"] ?? "No flags"}
              tone={
                r.validationStatus === "HIGH_RISK" ? "danger" : r.validationStatus === "CAUTION" ? "warning" : "neutral"
              }
            />
            <Text variant="bodyMedium">{r.title}</Text>
            <Text variant="small" tone="textMuted">{`${r.patientName} · ${formatDay(r.createdAt)}`}</Text>
            <Button
              title="Open patient"
              variant="secondary"
              fullWidth={false}
              onPress={() => router.push(`/patients/${r.userId}?name=${encodeURIComponent(r.patientName)}`)}
            />
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm }, row: { flexDirection: "row", gap: Spacing.sm } });
