import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Alert as NativeAlert, StyleSheet, Switch, View } from "react-native";

import { Badge, Button, Card, MenuGroup, Screen, ScreenHeader, Section, Text } from "@/components/ui";
import { DoctorReviewNotice, EmailVerifyNotice } from "@/features/auth/AccountNotices";
import { useTheme } from "@/hooks/use-theme";
import { envResult } from "@/config/env";
import { checkBackend, type BackendStatus } from "@/lib/health";
import { AvatarCard } from "./AvatarCard";
import { BellIcon } from "@/features/notifications/BellIcon";
import { TextSizeCard } from "./TextSizeCard";
import { usePush } from "@/features/notifications/push-context";
import { useApi, useSession, useUser } from "@/session/session";

const ROLE_LABEL = { patient: "Patient", doctor: "Doctor", admin: "Administrator" } as const;

/** Who is signed in, the server this app talks to, and sign out. Shared by the patient and doctor tabs. */
export function AccountScreen() {
  const user = useUser();
  const { signOut, biometric, setBiometricEnabled } = useSession();
  const colors = useTheme();
  const router = useRouter();
  const api = useApi();
  const push = usePush();
  const [bioError, setBioError] = useState<string | null>(null);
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
          await Promise.race([push.release(api), new Promise((resolve) => setTimeout(resolve, 3000))]); // never waits long
          await signOut();
        },
      },
    ]);
  }

  return (
    <Screen>
      <ScreenHeader title="Account" trailing={<BellIcon />} />

      <EmailVerifyNotice />
      <DoctorReviewNotice />

      {user.role === "admin" ? null : <AvatarCard />}
      <Card>
        <Text tone="textMuted">{user.email}</Text>
        <Badge label={ROLE_LABEL[user.role]} tone="info" />
        {!user.is_email_verified ? <Badge label="E-mail not confirmed yet" tone="warning" /> : null}
      </Card>

      <Section title="My account">
        <MenuGroup
          items={[
            ...(user.role === "patient"
              ? [
                  {
                    icon: "person-circle-outline" as const,
                    title: "My details",
                    description: "Contact, blood group, emergency contact",
                    onPress: () => router.push("/health/profile"),
                  },
                ]
              : []),
            ...(user.role === "doctor"
              ? [
                  {
                    icon: "time-outline" as const,
                    title: "Weekly hours",
                    description: "The times patients can book you",
                    onPress: () => router.push("/account/hours"),
                  },
                ]
              : []),
            {
              icon: "notifications-outline" as const,
              title: "Notifications",
              description: "Messages about your visits and records",
              onPress: () => router.push("/notifications"),
            },
          ]}
        />
      </Section>

      <Section title="Display">
        <TextSizeCard />
      </Section>

      <Section title="Security">
        {biometric.available ? (
          <Card>
            <View style={styles.row}>
              <View style={styles.grow}>
                <Text variant="label">Unlock with fingerprint or face</Text>
                <Text variant="small" tone="textMuted">
                  Ask for it when you open the app and after it has been away for a while.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Unlock with fingerprint or face"
                value={biometric.enabled}
                onValueChange={async (on) => {
                  setBioError(null);
                  const result = await setBiometricEnabled(on);
                  if (on && !result)
                    setBioError("It could not be turned on. Check that a fingerprint or face is set up on this phone.");
                }}
                trackColor={{ true: colors.primary }}
              />
            </View>
            {bioError ? (
              <Text variant="small" tone="danger" accessibilityRole="alert">
                {bioError}
              </Text>
            ) : null}
          </Card>
        ) : null}
      </Section>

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

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1, gap: 2 },
});
