import { useLocalSearchParams } from "expo-router";
import { Share, StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Badge, Button, Card, Screen, Text } from "@/components/ui";
import { formatMoney, paymentStatus } from "../logic";
import { usePayment } from "../queries";
import { clinicDateTime } from "../time";
import type { Payment } from "../types";

/** The receipt as text, for sharing. It holds only what the server recorded. */
export function receiptText(payment: Payment): string {
  const lines = [
    "Nora MedLink payment receipt",
    `Receipt: ${payment.invoice_number ?? payment.reference}`,
    `For: ${payment.purpose}`,
    `Amount: ${formatMoney(payment.amount, payment.currency)}`,
    `Status: ${paymentStatus(payment.status).label}`,
    `Date: ${clinicDateTime(payment.paid_at ?? payment.created_at)} (PKT)`,
    `Payment reference: ${payment.reference}`,
    "Nora MedLink is an academic prototype running in Stripe test mode. This receipt is not an official tax invoice.",
  ];
  return lines.join("\n");
}

export function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = usePayment(Number(id));
  return (
    <Screen edges={["left", "right"]}>
      <Async query={query}>{(payment) => <Receipt payment={payment} />}</Async>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="small" tone="textMuted">
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}

function Receipt({ payment }: { payment: Payment }) {
  const status = paymentStatus(payment.status);
  return (
    <>
      <Card accessibilityLabel="Receipt">
        <Text variant="caption" tone="textMuted">
          Receipt
        </Text>
        <Text variant="title">{payment.invoice_number ?? payment.reference}</Text>
        <Badge label={status.label} tone={status.tone} />
        <Row label="For" value={payment.purpose} />
        <Row label="Amount" value={formatMoney(payment.amount, payment.currency)} />
        <Row label="Paid with" value="Card, through Stripe" />
        <Row
          label={payment.paid_at ? "Paid on" : "Started on"}
          value={`${clinicDateTime(payment.paid_at ?? payment.created_at)} (PKT)`}
        />
        <Row label="Payment reference" value={payment.reference} />
        {payment.status === "REFUNDED" && payment.refunded_at ? (
          <Row label="Refunded on" value={`${clinicDateTime(payment.refunded_at)} (PKT)`} />
        ) : null}
      </Card>
      {payment.status === "REFUND_PENDING" ? (
        <Alert tone="info">
          The appointment was cancelled and a full refund was requested. Your bank may take several days to show it.
        </Alert>
      ) : null}
      {payment.status === "REFUND_FAILED" ? (
        <Alert tone="error">{`The appointment was cancelled, but the refund could not be requested automatically. Please contact support and quote reference ${payment.reference}.`}</Alert>
      ) : null}
      <Text variant="caption" tone="textMuted">
        Nora MedLink is an academic prototype running in Stripe test mode. This receipt is not an official tax invoice.
      </Text>
      <Button
        title="Share receipt"
        variant="secondary"
        onPress={() => Share.share({ message: receiptText(payment) })}
      />
    </>
  );
}

const styles = StyleSheet.create({ row: { gap: 2 } });
