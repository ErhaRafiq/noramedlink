import { useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useMarkTestDone, useMyTests, useTestsSeen } from "../queries";
import type { TestOrder } from "../types";

const URGENCY = { routine: "Routine", soon: "Soon", urgent: "Urgent" } as const;

/** Tests a doctor suggested. Marking one done, or attaching a report, never changes any medical result. */
export function TestsScreen() {
  const list = useMyTests();
  const seen = useTestsSeen();
  const done = useMarkTestDone();
  const pull = usePullRefresh(() => list.refetch());
  const items = list.data?.items ?? [];
  const hasNew = items.some((t) => t.is_new);
  useEffect(() => {
    if (hasNew && !seen.isPending && !seen.isSuccess) seen.mutate();
  }, [hasNew, seen]);
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      {list.isPending ? (
        <Skeleton height={120} />
      ) : list.isError ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your tests could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState icon="flask-outline" title="No tests yet" description="Tests your doctors suggest appear here." />
      ) : (
        items.map((t) => <TestCard key={t.id} test={t} busy={done.isPending} onDone={() => done.mutate(t.id)} />)
      )}
      {done.isError ? <Alert tone="error">{errorText(done.error, "The test could not be marked done.")}</Alert> : null}
    </Screen>
  );
}

function TestCard({ test, busy, onDone }: { test: TestOrder; busy: boolean; onDone: () => void }) {
  const router = useRouter();
  return (
    <Card accessibilityLabel={`Test: ${test.name}`}>
      <View style={styles.row}>
        <Badge
          label={URGENCY[test.urgency]}
          tone={test.urgency === "urgent" ? "danger" : test.urgency === "soon" ? "warning" : "neutral"}
        />
        {test.status === "done" ? <Badge label="Done" tone="success" /> : null}
        {test.status === "cancelled" ? <Badge label="Cancelled" tone="neutral" /> : null}
        {test.is_new ? <Badge label="New" tone="info" /> : null}
      </View>
      <Text variant="title" accessibilityRole="header">
        {test.name}
      </Text>
      <Text variant="small" tone="textMuted">{`Suggested by ${test.doctor_name}`}</Text>
      <Text>{test.reason}</Text>
      {test.prep ? <Text variant="small">{`Preparation: ${test.prep}`}</Text> : null}
      {test.due_date ? (
        <Text variant="small">{`Due: ${new Date(test.due_date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}</Text>
      ) : null}
      {test.report ? (
        <Button
          title={`See result: ${test.report.title}`}
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push(`/reports/${test.report!.id}`)}
        />
      ) : null}
      {test.status === "suggested" ? (
        <View style={styles.group}>
          <Button
            title="Upload the result"
            variant="secondary"
            fullWidth={false}
            onPress={() => router.push("/reports/upload")}
          />
          <Button
            title={busy ? "Saving..." : "Mark done"}
            fullWidth={false}
            loading={busy}
            disabled={busy}
            onPress={onDone}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  row: { flexDirection: "row", gap: Spacing.sm, flexWrap: "wrap" },
});
