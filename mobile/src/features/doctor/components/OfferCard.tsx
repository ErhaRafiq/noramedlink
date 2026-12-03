import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Alert, Button, Card, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { visitApi } from "../visit-api";
import type { DoctorOffer } from "../visit-types";

export function secondsLeft(until: string, now = Date.now()): number {
  return Math.max(0, Math.round((new Date(until).getTime() - now) / 1000));
}

/** A request waiting for this doctor's answer. No name, phone or address until it is accepted. */
export function OfferCard({ offer }: { offer: DoctorOffer }) {
  const api = useApi();
  const client = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = secondsLeft(offer.expires_at, now);

  const refresh = () => client.invalidateQueries({ queryKey: ["doctor"] });
  const accept = useMutation({ mutationFn: () => visitApi.accept(api, offer.id), onSettled: refresh });
  const decline = useMutation({ mutationFn: () => visitApi.decline(api, offer.id), onSettled: refresh });
  const escalate = useMutation({ mutationFn: () => visitApi.escalate(api, offer.id), onSettled: refresh });

  function confirmEscalate() {
    NativeAlert.alert(
      "Refer to emergency care?",
      "The patient is told to call 1122 and the request ends. Use this if you think it is an emergency.",
      [
        { text: "Not now", style: "cancel" },
        { text: "Refer to emergency care", style: "destructive", onPress: () => escalate.mutate() },
      ],
    );
  }

  const error = accept.error ?? decline.error ?? escalate.error;
  return (
    <Card accessibilityLabel={`Home visit request, ${offer.specialty}`}>
      <Text variant="bodyMedium">{offer.specialty}</Text>
      <Text>{offer.reason}</Text>
      <Text variant="small" tone="textMuted">
        {offer.distance}
      </Text>
      <Text variant="small" tone={left > 0 ? "warning" : "textMuted"}>
        {left > 0
          ? `Answer within ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`
          : "The time to answer has ended."}
      </Text>
      <View style={styles.row}>
        <Button
          title="Accept"
          fullWidth={false}
          loading={accept.isPending}
          disabled={left === 0}
          onPress={() => accept.mutate()}
        />
        <Button
          title="Decline"
          variant="secondary"
          fullWidth={false}
          loading={decline.isPending}
          onPress={() => decline.mutate()}
        />
        <Button title="Emergency referral" variant="danger" fullWidth={false} onPress={confirmEscalate} />
      </View>
      {error ? <Alert tone="error">{errorText(error, "That did not work. Try again.")}</Alert> : null}
    </Card>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm } });
