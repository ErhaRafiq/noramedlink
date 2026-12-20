import { AppHeader } from "@/components/brand/AppHeader";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { DoctorVisitCard } from "../components/DoctorVisitCard";
import { OfferCard } from "../components/OfferCard";
import { isOpenVisit, useDoctorVisits, useOffers, useVisitSettings } from "../visit-queries";

/** Home visits for a doctor: the settings in one line, requests waiting for an answer, visits in progress, earlier ones. */
export function DoctorVisitsScreen() {
  const router = useRouter();
  const offers = useOffers();
  const visits = useDoctorVisits();
  const settings = useVisitSettings();
  const pull = usePullRefresh(() => Promise.all([offers.refetch(), visits.refetch(), settings.refetch()]));
  const items = visits.data?.items ?? [];
  const live = items.filter((v) => isOpenVisit(v.status));
  const earlier = items.filter((v) => !isOpenVisit(v.status));
  const waiting = offers.data ?? [];
  const loading = offers.isPending || visits.isPending;

  return (
    <Screen refresh={pull}>
      <AppHeader />
      <Text variant="heading" accessibilityRole="header">
        Home visits
      </Text>
      <Card accessibilityLabel="Your home-visit settings">
        <View style={styles.row}>
          <Text variant="bodyMedium">Taking home visits</Text>
          {settings.data ? (
            <Badge label={settings.data.enabled ? "On" : "Off"} tone={settings.data.enabled ? "success" : "neutral"} />
          ) : null}
        </View>
        <Text variant="small" tone="textMuted">
          {settings.data?.enabled
            ? `Within ${settings.data.radius_km ?? "?"} km of your base. Requests arrive here and are shown for a few minutes.`
            : "Switch this on in the settings to receive requests."}
        </Text>
        <Button
          title="Settings"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push("/visits/settings")}
        />
      </Card>

      {loading ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading home visits" style={styles.group}>
          <Skeleton height={120} />
        </View>
      ) : offers.isError && visits.isError ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(offers.error, "Home visits could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => pull.onRefresh()} />
        </View>
      ) : (
        <>
          <View style={styles.group}>
            <Text variant="title">Waiting for your answer</Text>
            {waiting.length === 0 ? (
              <EmptyState
                icon="home-outline"
                title="No requests right now"
                description="New requests appear here by themselves."
              />
            ) : (
              waiting.map((offer) => <OfferCard key={offer.id} offer={offer} />)
            )}
          </View>
          {live.length > 0 ? (
            <View style={styles.group}>
              <Text variant="title">In progress</Text>
              {live.map((v) => (
                <DoctorVisitCard key={v.id} visit={v} />
              ))}
            </View>
          ) : null}
          {earlier.length > 0 ? (
            <View style={styles.group}>
              <Text variant="title">Earlier</Text>
              {earlier.map((v) => (
                <DoctorVisitCard key={v.id} visit={v} />
              ))}
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, flexWrap: "wrap" },
});
