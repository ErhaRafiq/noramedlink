import { useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Screen, Skeleton } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { VisitTracker } from "../components/VisitTracker";
import { useVisit } from "../queries";

/** One earlier request, as it ended. */
export function VisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const visit = useVisit(Number(id));
  const pull = usePullRefresh(() => visit.refetch());
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      {visit.isPending ? (
        <Skeleton height={160} />
      ) : visit.isError ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(visit.error, "This request could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => visit.refetch()} />
        </View>
      ) : (
        <VisitTracker visit={visit.data} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm } });
