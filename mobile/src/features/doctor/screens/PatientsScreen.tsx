import { AppHeader } from "@/components/brand/AppHeader";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Alert, Button, Card, EmptyState, Input, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { formatDay } from "@/features/health/format";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { doctorApi } from "../api";
import { accessText } from "../logic";
import { useOverview } from "../queries";

/** Patients whose record is open to this doctor, and the box where a patient's one-time code opens another. */
export function PatientsScreen() {
  const router = useRouter();
  const api = useApi();
  const client = useQueryClient();
  const overview = useOverview();
  const pull = usePullRefresh(() => overview.refetch());
  const [code, setCode] = useState("");

  const unlock = useMutation({
    mutationFn: () => doctorApi.unlock(api, code),
    onSuccess: async (result) => {
      setCode("");
      await client.invalidateQueries({ queryKey: ["doctor"] });
      router.push(`/patients/${result.patient.id}?name=${encodeURIComponent(result.patient.name)}`);
    },
  });
  const end = useMutation({
    mutationFn: (id: number) => doctorApi.endAccess(api, id),
    onSettled: () => client.invalidateQueries({ queryKey: ["doctor"] }),
  });

  function confirmEnd(id: number, name: string) {
    NativeAlert.alert("End access?", `${name}'s record will close. You will need a new code to open it again.`, [
      { text: "Keep open", style: "cancel" },
      { text: "End access", style: "destructive", onPress: () => end.mutate(id) },
    ]);
  }

  const patients = overview.data?.patients ?? [];
  return (
    <Screen sensitive refresh={pull}>
      <AppHeader />
      <Text variant="heading" accessibilityRole="header">
        Patients
      </Text>
      <Card>
        <Text variant="title">Open a patient&apos;s record</Text>
        <Text tone="textMuted">
          Ask the patient for the one-time code from their app. It works once and opens the record for a short time.
          Every opening is logged and the patient is told.
        </Text>
        <Input
          label="One-time code"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={12}
          editable={!unlock.isPending}
        />
        {unlock.isError ? (
          <Alert tone="error">{errorText(unlock.error, "The code could not be checked. Try again.")}</Alert>
        ) : null}
        <Button
          title="Open record"
          onPress={() => unlock.mutate()}
          loading={unlock.isPending}
          disabled={code.trim().length < 4}
        />
      </Card>

      <View style={styles.group}>
        <Text variant="title">Open now</Text>
        {overview.isPending ? (
          <Skeleton height={100} />
        ) : overview.isError && patients.length === 0 ? (
          <Alert tone="error">{errorText(overview.error, "Your patients could not be loaded.")}</Alert>
        ) : patients.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="No records open"
            description="A patient's record opens only with their code, and closes by itself after a short time."
          />
        ) : (
          patients.map((p) => (
            <Card key={p.id} accessibilityLabel={p.name}>
              <Text variant="bodyMedium">{p.name}</Text>
              <Text variant="small" tone="textMuted">
                {accessText(p.accessExpiresAt)}
              </Text>
              {p.latestVitals ? (
                <Text variant="small">{`Last reading ${formatDay(p.latestVitals.createdAt)}: blood pressure ${p.latestVitals.bloodPressure}, sugar ${p.latestVitals.sugarLevel}`}</Text>
              ) : (
                <Text variant="small" tone="textMuted">
                  No readings yet.
                </Text>
              )}
              <View style={styles.row}>
                <Button
                  title="Open record"
                  variant="secondary"
                  fullWidth={false}
                  accessibilityLabel={`Open the record of ${p.name}`}
                  onPress={() => router.push(`/patients/${p.id}?name=${encodeURIComponent(p.name)}`)}
                />
                <Button
                  title="End access"
                  variant="ghost"
                  fullWidth={false}
                  accessibilityLabel={`End access to ${p.name}`}
                  onPress={() => confirmEnd(p.id, p.name)}
                />
              </View>
            </Card>
          ))
        )}
        {end.isError ? (
          <Alert tone="error">{errorText(end.error, "Access could not be ended. Try again.")}</Alert>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
