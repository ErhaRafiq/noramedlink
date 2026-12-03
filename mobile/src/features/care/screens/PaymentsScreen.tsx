import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { errorText } from "@/lib/errors-text";
import { formatMoney, paymentStatus } from "../logic";
import { usePayments } from "../queries";
import { clinicDay } from "../time";

export function PaymentsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const list = usePayments();
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Screen edges={["left", "right"]}>
      {list.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading payments" style={styles.group}>
          <Skeleton height={84} />
          <Skeleton height={84} />
        </View>
      ) : list.isError && items.length === 0 ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your payments could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="card-outline"
          title="No payments yet"
          description="When you pay for an appointment, the receipt appears here."
        />
      ) : (
        <View style={styles.group}>
          {items.map((payment) => {
            const status = paymentStatus(payment.status);
            return (
              <Pressable
                key={payment.id}
                accessibilityRole="button"
                accessibilityLabel={`${payment.purpose}. ${formatMoney(payment.amount, payment.currency)}. ${status.label}. ${clinicDay(payment.paid_at ?? payment.created_at)}.`}
                onPress={() => router.push({ pathname: "/doctors/payments/[id]", params: { id: String(payment.id) } })}
                style={({ pressed }) => [
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text variant="bodyMedium">{payment.purpose}</Text>
                <Text
                  variant="small"
                  tone="textMuted"
                >{`${formatMoney(payment.amount, payment.currency)} · ${clinicDay(payment.paid_at ?? payment.created_at)}`}</Text>
                <View style={styles.badges}>
                  <Badge label={status.label} tone={status.tone} />
                </View>
              </Pressable>
            );
          })}
          {list.hasNextPage ? (
            <Button
              title="Show more"
              variant="secondary"
              onPress={() => list.fetchNextPage()}
              loading={list.isFetchingNextPage}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.lg, gap: Spacing.xs },
  badges: { flexDirection: "row", gap: Spacing.xs },
});
