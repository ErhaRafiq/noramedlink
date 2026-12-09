import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Alert, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { clinicDateTime } from "@/features/care/time";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { visitsApi } from "../api";
import { ClinicList } from "../components/ClinicList";
import { VisitTracker } from "../components/VisitTracker";
import { isLive } from "../logic";
import { useLegacy, useRefreshVisits, useVisits } from "../queries";

/** Home visits: the 1122 notice first, then the live visit (or the request button), then earlier visits. */
export function HomeVisitsScreen() {
  const router = useRouter();
  const api = useApi();
  const visits = useVisits();
  const legacy = useLegacy();
  const refresh = useRefreshVisits();
  const items = visits.data?.items ?? [];
  const active = items.find(isLive);
  const past = items.filter((v) => v !== active);

  const pull = usePullRefresh(() => Promise.all([visits.refetch(), legacy.refetch()]));

  const cancel = useMutation({
    mutationFn: (id: number) => visitsApi.cancel(api, id),
    onSettled: () => refresh(),
  });

  function confirmCancel(id: number) {
    NativeAlert.alert("Cancel this request?", "The doctor will be told. You can send a new request later.", [
      { text: "Keep it", style: "cancel" },
      { text: "Cancel request", style: "destructive", onPress: () => cancel.mutate(id) },
    ]);
  }

  return (
    <Screen sensitive refresh={pull}>
      <Text variant="heading" accessibilityRole="header">
        Home visits
      </Text>
      <Alert tone="error">
        If this is an emergency, call 1122 or go to the nearest emergency department now. This is not an ambulance or
        emergency service. Do not wait for a reply here.
      </Alert>
      <Text tone="textMuted">
        For problems that are not an emergency and do not need a hospital. The best-matched nearby doctor is asked
        first.
      </Text>

      {visits.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading home visits" style={styles.group}>
          <Skeleton height={140} />
        </View>
      ) : visits.isError && items.length === 0 ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(visits.error, "Your home visits could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => visits.refetch()} />
        </View>
      ) : (
        <>
          {active ? (
            <View style={styles.group}>
              <Text variant="title">Your request</Text>
              <VisitTracker visit={active} onCancel={() => confirmCancel(active.id)} cancelling={cancel.isPending} />
              {cancel.isError ? (
                <Alert tone="error">{errorText(cancel.error, "The request could not be cancelled. Try again.")}</Alert>
              ) : null}
            </View>
          ) : (
            <>
              <Button title="Ask for a home visit" onPress={() => router.push("/doctors/home-visits/request")} />
              {items[0]?.status === "no_doctor_found" ? (
                <ClinicList intro="No registered doctor could take your last request. You can call one of these clinics directly, or send a new request." />
              ) : null}
            </>
          )}

          {past.length > 0 ? (
            <View style={styles.group}>
              <Text variant="title">Earlier requests</Text>
              {past.map((visit) => (
                <Card key={visit.id}>
                  <Text variant="bodyMedium">{visit.doctor?.name ?? visit.status_label}</Text>
                  <Text variant="small" tone="textMuted">
                    {`${visit.status_label} · ${clinicDateTime(visit.created_at)} (PKT)`}
                  </Text>
                  <Button
                    title="Details"
                    variant="secondary"
                    fullWidth={false}
                    accessibilityLabel={`Details of the request from ${clinicDateTime(visit.created_at)}`}
                    onPress={() => router.push(`/doctors/home-visits/${visit.id}`)}
                  />
                </Card>
              ))}
            </View>
          ) : !active ? (
            <EmptyState
              icon="home-outline"
              title="No home visits yet"
              description="Ask for a doctor at home for a problem that can wait for a visit."
            />
          ) : null}

          {(legacy.data ?? []).length > 0 ? (
            <View style={styles.group}>
              <Text variant="title">From before home visits</Text>
              {(legacy.data ?? []).map((old) => (
                <Card key={old.id}>
                  <Text>{old.symptoms}</Text>
                  <Text variant="small" tone="textMuted">{`${clinicDateTime(old.created_at)} · ${old.note}`}</Text>
                </Card>
              ))}
            </View>
          ) : null}
        </>
      )}
      <Text variant="small" tone="textMuted">
        Your location is used to find doctors near you. Doctors see a rounded straight-line distance until they accept.
        The matching knowledge is a demo and has not been reviewed clinically.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm } });
