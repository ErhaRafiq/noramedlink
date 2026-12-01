import { useEffect, useState } from "react";
import { Alert as NativeAlert } from "react-native";

import { Badge, Button, Card, Screen, Text } from "@/components/ui";
import { envResult } from "@/config/env";
import { checkBackend, type BackendStatus } from "@/lib/health";
import { useSession, useUser } from "@/session/session";

const ROLE_LABEL = { patient: "Patient", doctor: "Doctor", admin: "Administrator" } as const;

/** Who is signed in, the server this app talks to, and sign out. Shared by the patient and doctor tabs. */
export function AccountScreen() {
  const user = useUser();
  const { signOut } = useSession();
  const [server, setServer] = useState<BackendStatus | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!envResult.ok) return;
    let live = true;
    checkBackend(envResult.env.apiUrl).then((result) => live && setServer(result));
    return () => {
      live = false;
    };
  }, []);

  function confirmSignOut() {
    NativeAlert.alert("Sign out?", "You will need to sign in again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          setSigningOut(true);
          await signOut();
        },
      },
    ]);
  }

  return (
    <Screen>
      <Text variant="heading" accessibilityRole="header">
        Account
      </Text>

      <Card>
        <Text variant="title">{user.full_name}</Text>
        <Text tone="textMuted">{user.email}</Text>
        <Badge label={ROLE_LABEL[user.role]} tone="info" />
        {!user.is_email_verified ? <Badge label="E-mail not confirmed yet" tone="warning" /> : null}
      </Card>

      <Card>
        <Text variant="label">Server</Text>
        <Text variant="small" tone="textMuted" selectable>
          {envResult.ok ? envResult.env.apiUrl : ""}
        </Text>
        {server === null ? (
          <Text variant="small" tone="textMuted">
            Checking…
          </Text>
        ) : server.reachable ? (
          <Text variant="small" tone="success">
            Connected
          </Text>
        ) : (
          <Text variant="small" tone="danger">
            {server.reason}
          </Text>
        )}
      </Card>

      <Button title="Sign out" variant="danger" onPress={confirmSignOut} loading={signingOut} />
    </Screen>
  );
}
