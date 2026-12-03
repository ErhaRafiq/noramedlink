import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Screen, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { healthApi } from "../api";

/** Minutes left until `at` (never below zero). */
export const minutesUntil = (at: string, now = Date.now()) =>
  Math.max(0, Math.ceil((new Date(at).getTime() - now) / 60_000));

/**
 * Make a one-time code for the doctor the patient is seeing. The doctor types it in their app to open the record for a short
 * time. The patient is told each time a doctor opens it, and every opening is logged.
 */
export function ShareRecordScreen() {
  const api = useApi();
  const [now, setNow] = useState(() => Date.now());
  const make = useMutation({
    mutationFn: () => healthApi.shareCode(api),
    onSuccess: () => setNow(Date.now()), // the countdown starts from the moment the code arrives
  });
  const code = make.data?.otp;
  useEffect(() => {
    if (!code) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [code]);
  const left = code ? minutesUntil(code.expiresAt, now) : 0;

  return (
    <Screen sensitive edges={["left", "right"]}>
      <Text tone="textMuted">
        Give this code only to the doctor you are seeing. It works once and opens your record for a short time. You are
        told when a doctor opens it.
      </Text>
      {code ? (
        <Card accessibilityLabel="Your one-time code" accessibilityLiveRegion="polite">
          <Text variant="label">Your one-time code</Text>
          <Text variant="heading" selectable style={styles.code}>
            {code.code}
          </Text>
          <Text tone={left > 0 ? "textMuted" : "danger"}>
            {left > 0
              ? `It stops working in about ${left} minute${left === 1 ? "" : "s"}.`
              : "This code has expired. Make a new one."}
          </Text>
        </Card>
      ) : null}
      {make.isError ? (
        <Alert tone="error">{errorText(make.error, "The code could not be made. Try again.")}</Alert>
      ) : null}
      <View style={styles.group}>
        <Button
          title={code ? "Make a new code" : "Make a one-time code"}
          onPress={() => make.mutate()}
          loading={make.isPending}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  code: { letterSpacing: 4 },
});
