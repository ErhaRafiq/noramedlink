import { useQuery } from "@tanstack/react-query";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { healthApi } from "../api";
import { formatDay } from "../format";

/** Prescriptions doctors have written for the patient. A cancelled one is shown as cancelled, never hidden. */
export function PrescriptionsScreen() {
  const api = useApi();
  const list = useQuery({ queryKey: ["prescriptions"], queryFn: ({ signal }) => healthApi.prescriptions(api, signal) });
  const pull = usePullRefresh(() => list.refetch());
  const items = list.data?.items ?? [];
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      {list.isPending ? (
        <Skeleton height={120} />
      ) : list.isError ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your prescriptions could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title="No prescriptions yet"
          description="Prescriptions from your doctors appear here."
        />
      ) : (
        items.map((p) => (
          <Card key={p.id} accessibilityLabel={`Prescription from ${p.doctor_name}`}>
            <Text variant="bodyMedium">{p.doctor_name}</Text>
            <Text variant="small" tone="textMuted">
              {formatDay(p.created_at)}
            </Text>
            {p.status === "cancelled" ? <Badge label="Cancelled" tone="danger" /> : null}
            {p.items.map((item, i) => (
              <View key={i} style={styles.group}>
                <Text variant="bodyMedium">{item.medicine}</Text>
                <Text>{[item.how_to_take, item.duration].filter(Boolean).join(" · ")}</Text>
                {item.instructions ? (
                  <Text variant="small" tone="textMuted">
                    {item.instructions}
                  </Text>
                ) : null}
              </View>
            ))}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.xs } });
