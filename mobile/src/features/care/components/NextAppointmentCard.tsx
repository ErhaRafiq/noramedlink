import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Badge, Button, Card, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { groupAppointments, JOIN_TEXT, joinState, modeLabel } from "../logic";
import { useAllAppointments } from "../queries";
import { whenText } from "../time";

/** The soonest upcoming appointment, or an invitation to book one. */
export function NextAppointmentCard() {
  const router = useRouter();
  const query = useAllAppointments();
  const items = query.items;
  const next = groupAppointments(items).upcoming[0];
  const join = next ? joinState(next) : "not-online";

  return (
    <Card accessibilityLabel="Next appointment">
      <Text variant="label">Next appointment</Text>
      {query.isPending ? (
        <Skeleton height={20} width="60%" />
      ) : query.isError && items.length === 0 ? (
        <Text variant="small" tone="textMuted">
          Your appointments could not be loaded.
        </Text>
      ) : next ? (
        <View style={styles.group}>
          <Text variant="bodyMedium">{next.doctor_name}</Text>
          <Text variant="small" tone="textMuted">{`${whenText(next.date)} (PKT)`}</Text>
          <View style={styles.badges}>
            <Badge label={modeLabel(next.mode)} tone="info" />
          </View>
          {join === "later" || join === "no-link" ? (
            <Text variant="small" tone="textMuted">
              {JOIN_TEXT[join]}
            </Text>
          ) : null}
          {join === "open" ? (
            <Text variant="small" tone="success">
              The online visit is open. Join it from My appointments.
            </Text>
          ) : null}
          <Button
            title="My appointments"
            variant="secondary"
            fullWidth={false}
            onPress={() => router.push("/doctors/my-appointments")}
          />
        </View>
      ) : (
        <View style={styles.group}>
          <Text variant="small" tone="textMuted">
            No upcoming appointment.
          </Text>
          <Button title="Find a doctor" variant="secondary" fullWidth={false} onPress={() => router.push("/doctors")} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.xs },
  badges: { flexDirection: "row", gap: Spacing.xs },
});
