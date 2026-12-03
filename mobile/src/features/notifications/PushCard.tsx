import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { Alert, Button, Card, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useApi, useUser } from "@/session/session";
import type { EnableResult } from "./push";
import { usePush } from "./push-context";

const PROBLEM: Record<"denied" | "no-project" | "unsupported", string> = {
  denied: "Notifications are blocked for this app. Allow them in the phone's settings, then try again.",
  "no-project":
    "This build is not linked to the Expo project yet, so the phone cannot get a push address. Run `eas init` once and make a new build.",
  unsupported: "Push notifications are not available in this version of the app (the web preview).",
};

/** Switch push notifications on or off for this phone. The lock screen only ever says that something happened. */
export function PushCard() {
  const user = useUser();
  const api = useApi();
  const push = usePush();
  const client = useQueryClient();
  const status = useQuery({ queryKey: ["push-status", user.id], queryFn: () => push.status(user.id) });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(work: () => Promise<EnableResult | void>) {
    setBusy(true);
    setProblem(null);
    try {
      const result = await work();
      if (result && result.kind !== "on") setProblem(result.kind === "failed" ? result.message : PROBLEM[result.kind]);
    } catch {
      setProblem("That did not work. Try again.");
    }
    await client.invalidateQueries({ queryKey: ["push-status", user.id] });
    setBusy(false);
  }

  const state = status.data ?? "off";
  return (
    <Card accessibilityLabel="Push notifications">
      <Text variant="title">Push notifications</Text>
      <Text tone="textMuted">
        Get a short message on this phone when something changes. The lock screen only says that something happened,
        never what: open the app to read it.
      </Text>
      {status.isPending ? null : state === "on" ? (
        <View style={styles.group}>
          <Text tone="success" variant="bodyMedium">
            Push notifications are on for this phone.
          </Text>
          <Button
            title="Turn off"
            variant="secondary"
            fullWidth={false}
            loading={busy}
            onPress={() => void run(() => push.disable(api, user.id))}
          />
        </View>
      ) : state === "denied" ? (
        <View style={styles.group}>
          <Alert tone="warning">{PROBLEM.denied}</Alert>
          <Button
            title="Open settings"
            variant="secondary"
            fullWidth={false}
            onPress={() => void Linking.openSettings()}
          />
        </View>
      ) : state === "unsupported" ? (
        <Text tone="textMuted">{PROBLEM.unsupported}</Text>
      ) : (
        <Button
          title="Turn on push notifications"
          loading={busy}
          onPress={() => void run(() => push.enable(api, user.id))}
        />
      )}
      {problem ? <Alert tone="error">{problem}</Alert> : null}
    </Card>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm } });
