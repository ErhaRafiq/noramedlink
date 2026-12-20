import { Share, StyleSheet, View } from "react-native";

import { Alert, Button, Card, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { formatDay } from "@/features/health/format";
import { useBodySummary, useHealthRecord, useMedications, useProfile } from "@/features/health/queries";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { buildRecordText } from "./record-text";

/** A plain-text copy of the patient's own record, sent through the phone's share sheet (save, message or print from there). */
export function ShareRecordScreen() {
  const profile = useProfile();
  const record = useHealthRecord();
  const body = useBodySummary();
  const medicines = useMedications();
  const pull = usePullRefresh(async () => {
    await Promise.all([profile.refetch(), record.refetch(), body.refetch(), medicines.refetch()]);
  });
  const ready = profile.data && record.data && medicines.data;
  const failed = profile.isError || record.isError || medicines.isError;
  const text = ready
    ? buildRecordText({
        name: profile.data!.account.full_name,
        entries: record.data!,
        body: body.data ?? null,
        medicines: medicines.data!,
        today: formatDay(new Date().toISOString()),
      })
    : "";

  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      <Text tone="textMuted">
        This is your own record as text. It leaves the app only if you choose where to send it.
      </Text>
      {failed ? (
        <Alert tone="error">Your record could not be loaded. Pull down to try again.</Alert>
      ) : !ready ? (
        <Skeleton height={160} />
      ) : (
        <View style={styles.group}>
          <Card accessibilityLabel="Record preview">
            <Text variant="small" selectable>
              {text}
            </Text>
          </Card>
          <Button title="Share or print" onPress={() => Share.share({ title: "My health record", message: text })} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.md } });
