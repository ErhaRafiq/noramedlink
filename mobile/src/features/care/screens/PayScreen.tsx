import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";

import { Alert, Button, Card, Screen, Text } from "@/components/ui";
import { isSafeWebUrl } from "@/lib/safe-url";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { careApi } from "../api";
import { formatMoney, paymentStatus, waitForPayment } from "../logic";
import { careKeys } from "../queries";
import type { Payment } from "../types";

/**
 * Pay for an appointment on Stripe's own page, opened in the phone's secure browser (card details never touch this app).
 * When the person comes back, the payment is asked for until Stripe has confirmed it with the server.
 */
export function PayScreen() {
  const { appointmentId, amount, doctor } = useLocalSearchParams<{
    appointmentId: string;
    amount: string;
    doctor: string;
  }>();
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const [result, setResult] = useState<Payment | null>(null);

  const pay = useMutation({
    mutationFn: async () => {
      const checkout = await careApi.checkout(api, Number(appointmentId));
      // Stripe's page is always https; anything else is not a payment page and is never opened
      if (!isSafeWebUrl(checkout.checkout_url)) throw new Error("The payment page address was not valid.");
      await WebBrowser.openBrowserAsync(checkout.checkout_url);
      return waitForPayment(() => careApi.payment(api, checkout.payment.id));
    },
    onSuccess: async (payment) => {
      setResult(payment);
      await Promise.all([
        client.invalidateQueries({ queryKey: careKeys.appointments }),
        client.invalidateQueries({ queryKey: careKeys.payments }),
      ]);
    },
  });

  if (result) {
    const status = paymentStatus(result.status);
    const paid = result.status.toUpperCase() === "PAID";
    const pending = result.status.toUpperCase() === "PENDING";
    return (
      <Screen edges={["left", "right"]}>
        <Alert
          tone={paid ? "success" : pending ? "info" : "error"}
          title={
            paid ? "Payment received" : pending ? "Waiting for confirmation" : `Payment ${status.label.toLowerCase()}`
          }
        >
          {paid
            ? `${formatMoney(result.amount, result.currency)} paid for ${result.purpose.replace("Consultation with ", "")}.`
            : pending
              ? "We are still waiting for the payment to be confirmed. Check your payments in a moment: if it went through, it will show as paid."
              : "The payment did not go through. You were not charged. You can try again."}
        </Alert>
        {paid || pending ? (
          <Button
            title="View receipt"
            onPress={() => router.replace({ pathname: "/doctors/payments/[id]", params: { id: String(result.id) } })}
          />
        ) : (
          <Button title="Try again" onPress={() => (setResult(null), pay.reset())} />
        )}
        <Button
          title="My appointments"
          variant="secondary"
          onPress={() => router.replace("/doctors/my-appointments")}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={["left", "right"]}>
      <Card>
        <Text variant="title">{doctor}</Text>
        <Text variant="heading">{formatMoney(Number(amount))}</Text>
        <Text variant="small" tone="textMuted">
          You pay on Stripe&apos;s secure page, in your browser. Nora MedLink never sees your card number.
        </Text>
        <Text variant="caption" tone="textMuted">
          Nora MedLink is an academic prototype: payments run in Stripe test mode, so no real money moves.
        </Text>
      </Card>
      {pay.isError ? (
        <Alert tone="error">{errorText(pay.error, "The payment could not be started. Try again.")}</Alert>
      ) : null}
      {pay.isPending ? (
        <Alert tone="info" title="Payment in progress">
          Finish on the payment page, then come back. Checking the result…
        </Alert>
      ) : null}
      <Button
        title={`Pay ${formatMoney(Number(amount))} by card`}
        onPress={() => pay.mutate()}
        loading={pay.isPending}
      />
      <Button title="Not now" variant="ghost" onPress={() => router.back()} disabled={pay.isPending} />
    </Screen>
  );
}
