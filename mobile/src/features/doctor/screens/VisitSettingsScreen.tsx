import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Input, Screen, SegmentedControl, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { validLatitude, validLongitude } from "@/features/visits/logic";
import { useDeviceLocation } from "@/features/visits/location-context";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { visitApi } from "../visit-api";
import { visitKeys, useVisitSettings } from "../visit-queries";
import type { VisitSettings } from "../visit-types";

/** Pure: what to tell the server, or the first thing wrong with the form. */
export function settingsPayload(form: { enabled: boolean; radius: string; lat: string; lng: string; fee: string }) {
  if (!form.enabled) return { error: null, body: { enabled: false } as const };
  const radius = Number(form.radius);
  if (!(radius >= 1 && radius <= 50)) return { error: "The distance must be between 1 and 50 km.", body: null };
  if (!validLatitude(form.lat) || !validLongitude(form.lng))
    return { error: "Set your base place: use your location or type the latitude and longitude.", body: null };
  const fee = form.fee.trim() === "" ? null : Number(form.fee);
  if (fee !== null && !(fee >= 200 && fee <= 100_000))
    return { error: "The fee must be between PKR 200 and 100,000.", body: null };
  return {
    error: null,
    body: {
      enabled: true,
      radius_km: radius,
      latitude: Number(form.lat),
      longitude: Number(form.lng),
      home_visit_fee: fee,
    } as const,
  };
}

/** Loads the settings, then hands them to the form, which starts from them and keeps its own edits. */
export function VisitSettingsScreen() {
  const current = useVisitSettings();
  if (current.isPending) {
    return (
      <Screen edges={["left", "right"]}>
        <Skeleton height={160} />
      </Screen>
    );
  }
  if (current.isError) {
    return (
      <Screen edges={["left", "right"]}>
        <Alert tone="error">{errorText(current.error, "Your settings could not be loaded.")}</Alert>
        <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => current.refetch()} />
      </Screen>
    );
  }
  return <SettingsEditor initial={current.data} />;
}

/** Switch home visits on or off, set how far the doctor will travel from a base place, and the home-visit fee. */
function SettingsEditor({ initial }: { initial: VisitSettings }) {
  const router = useRouter();
  const api = useApi();
  const client = useQueryClient();
  const device = useDeviceLocation();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [radius, setRadius] = useState(initial.radius_km !== null ? String(initial.radius_km) : "10");
  const [lat, setLat] = useState(initial.latitude !== null ? String(initial.latitude) : "");
  const [lng, setLng] = useState(initial.longitude !== null ? String(initial.longitude) : "");
  const [fee, setFee] = useState(initial.home_visit_fee !== null ? String(initial.home_visit_fee) : "");
  const [locating, setLocating] = useState(false);
  const [locationProblem, setLocationProblem] = useState<string | null>(null);
  const [showProblem, setShowProblem] = useState(false);

  const plan = settingsPayload({ enabled, radius, lat, lng, fee });
  const save = useMutation({
    mutationFn: () => visitApi.saveSettings(api, plan.body!),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: visitKeys.settings });
      router.back();
    },
  });

  async function locate() {
    setLocating(true);
    setLocationProblem(null);
    const result = await device.current();
    setLocating(false);
    if (result.kind === "found") {
      setLat(String(Number(result.place.latitude.toFixed(5))));
      setLng(String(Number(result.place.longitude.toFixed(5))));
    } else {
      setLocationProblem(
        result.kind === "denied"
          ? "Location permission was refused. Allow it in the phone's settings, or type your coordinates."
          : "Your location could not be found. Try again, or type your coordinates.",
      );
    }
  }

  return (
    <Screen edges={["left", "right"]}>
      <SegmentedControl<"on" | "off">
        label="Taking home visits"
        value={enabled ? "on" : "off"}
        options={[
          { value: "off", label: "Off" },
          { value: "on", label: "On" },
        ]}
        onChange={(v) => setEnabled(v === "on")}
      />
      {enabled ? (
        <Card>
          <Input
            label="How far you will travel (km)"
            value={radius}
            onChangeText={(v) => setRadius(v.replace(/[^\d.]/g, ""))}
            keyboardType="decimal-pad"
          />
          <View style={styles.group}>
            <Text variant="label">Your base place</Text>
            <Button
              title="Use my location"
              variant="secondary"
              fullWidth={false}
              loading={locating}
              onPress={() => void locate()}
            />
            {locationProblem ? <Alert tone="warning">{locationProblem}</Alert> : null}
            <Input label="Latitude" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
            <Input label="Longitude" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
          </View>
          <Input
            label="Home-visit fee (PKR, optional)"
            value={fee}
            onChangeText={(v) => setFee(v.replace(/\D/g, ""))}
            keyboardType="number-pad"
          />
          <Text variant="small" tone="textMuted">
            {initial.note}
          </Text>
        </Card>
      ) : null}
      {showProblem && plan.error ? <Alert tone="error">{plan.error}</Alert> : null}
      {save.isError ? <Alert tone="error">{errorText(save.error, "The settings could not be saved.")}</Alert> : null}
      <Button
        title="Save settings"
        loading={save.isPending}
        onPress={() => {
          setShowProblem(true);
          if (plan.body) save.mutate();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm } });
