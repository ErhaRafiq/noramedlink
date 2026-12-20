import { useQuery } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { formatDay, formatTime } from "@/features/health/format";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";

type Row = {
  id: number;
  action_label: string;
  actor_name: string | null;
  actor_role: "doctor" | "admin";
  detail: string;
  created_at: string;
};

/** Who opened or changed this patient's record, newest first. Names and times only, never record content. */
export function AccessHistoryScreen() {
  const api = useApi();
  const list = useQuery({
    queryKey: ["access-history"],
    queryFn: ({ signal }) =>
      api.get<{ items: Row[]; total: number }>("/patient/access-history", { signal, query: { limit: 50 } }),
  });
  const pull = usePullRefresh(() => list.refetch());
  const items = list.data?.items ?? [];
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      <Text tone="textMuted">
        Every time a doctor or administrator looked at or changed your record is listed here.
      </Text>
      {list.isPending ? (
        <Skeleton height={100} />
      ) : list.isError ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "The history could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="eye-off-outline"
          title="Nobody has opened your record"
          description="When someone does, it is listed here."
        />
      ) : (
        items.map((row) => (
          <Card key={row.id} accessibilityLabel={`${row.action_label}, ${row.actor_name ?? "someone"}`}>
            <Badge label={row.actor_role === "doctor" ? "Doctor" : "Administrator"} tone="info" />
            <Text variant="bodyMedium">{row.action_label}</Text>
            <Text
              variant="small"
              tone="textMuted"
            >{`${row.actor_name ?? "A user"} · ${formatDay(row.created_at)} ${formatTime(row.created_at)}`}</Text>
            {row.detail ? <Text variant="small">{row.detail}</Text> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm } });
