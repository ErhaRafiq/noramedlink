import { useState } from "react";
import { Alert as NativeAlert, Linking, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, Chip, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { dialLink, openWebUrl } from "@/lib/safe-url";
import { useSession } from "@/session/session";
import { clinicMapsUrl, collectedLabel, googleRatingLabel } from "../logic";
import { useDeviceLocation } from "../location-context";
import { useClinics } from "../queries";
import type { ClinicListing, Place } from "../types";

/** What the disabled button says. These listings have no account here, so nothing can be sent to them. */
export const NOT_CONNECTED_LABEL = "Not available: not connected with Nora MedLink yet";

const INTRO =
  "These are public Google Maps listings. Nora has not checked them, they have not agreed to take requests here, and nothing on this list is sent to them.";

/**
 * Real clinics and doctors from public Google Maps listings, nearest first, with a specialty filter. They are unverified
 * and not on Nora: no PMDC badge, and no way to send a request (the button is disabled and calls nothing).
 * `variant="section"` is the middle section of the doctor choice; `"standalone"` is the list shown after "no doctor found".
 * Pass the patient's place, or leave it out and the list asks for the phone's location.
 */
export function ClinicList({
  place,
  intro,
  variant = "standalone",
}: {
  place?: Pick<Place, "latitude" | "longitude"> | null;
  intro?: string;
  variant?: "section" | "standalone";
}) {
  const device = useDeviceLocation();
  const { signOut } = useSession();
  const [own, setOwn] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [specialty, setSpecialty] = useState<string | undefined>(undefined);
  const where = place ?? own;
  const clinics = useClinics(where ?? null, specialty);

  const pages = clinics.data?.pages ?? [];
  const first = pages[0];
  const items = pages.flatMap((page) => page.items);
  const inChoice = variant === "section";

  async function locate() {
    setLocating(true);
    setProblem(null);
    const result = await device.current();
    setLocating(false);
    if (result.kind === "found") setOwn(result.place);
    else
      setProblem(
        result.kind === "denied"
          ? "Location permission was refused. Allow it in the phone's settings to sort the clinics by distance."
          : result.kind === "unavailable"
            ? "Location is switched off on this phone. Turn it on to sort the clinics by distance."
            : "Your location could not be found. Try again.",
      );
  }

  return (
    <View style={styles.section} testID={inChoice ? "clinic-section" : "clinic-standalone"}>
      <Text variant="title" accessibilityRole="header">
        {inChoice
          ? "Not available yet (not connected with Nora MedLink)"
          : "Real clinics & doctors near you (unverified, not on Nora, call them directly)"}
      </Text>
      {inChoice ? (
        <Text tone="textMuted">
          Real clinics and doctors from Google Maps (unverified, not on Nora). They have not joined Nora MedLink, so a
          request cannot be sent to them. Call them directly.
        </Text>
      ) : null}
      {intro ? <Text tone="textMuted">{intro}</Text> : null}
      <Text variant="small" tone="textMuted">
        {first?.notice ?? INTRO}
      </Text>
      <View style={styles.join}>
        <Text variant="small" tone="textMuted">
          Are you a doctor?
        </Text>
        <Button
          title="Sign out and join as a doctor"
          variant="ghost"
          fullWidth={false}
          onPress={() =>
            NativeAlert.alert(
              "Sign out to join as a doctor?",
              "Doctor accounts are created from the sign-up screen, which needs you to be signed out of this patient account. After signing out, choose Create account, then Doctor. Anything you have typed in the request form will be lost.",
              [
                { text: "Stay here", style: "cancel" },
                { text: "Sign out and continue", style: "destructive", onPress: () => void signOut() },
              ],
            )
          }
        />
      </View>

      {!where ? (
        <View style={styles.group}>
          <Button
            title="Use my location to sort by distance"
            variant="secondary"
            loading={locating}
            onPress={() => void locate()}
          />
          {problem ? <Alert tone="warning">{problem}</Alert> : null}
        </View>
      ) : clinics.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading clinics" style={styles.group}>
          <Skeleton height={120} />
        </View>
      ) : clinics.isError && !first ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(clinics.error, "The list of clinics could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => clinics.refetch()} />
        </View>
      ) : (
        <>
          {first && first.specialties.length > 0 ? (
            <View style={styles.chips} accessibilityLabel="Filter by specialty">
              <Chip label="All" selected={specialty === undefined} onPress={() => setSpecialty(undefined)} />
              {first.specialties.map((s) => (
                <Chip
                  key={s.key}
                  label={`${s.label} (${s.count})`}
                  selected={specialty === s.key}
                  onPress={() => setSpecialty(s.key)}
                />
              ))}
            </View>
          ) : null}

          {items.length === 0 ? <Text tone="textMuted">No clinics are listed for this choice yet.</Text> : null}
          {items.map((clinic) => (
            <ClinicCard key={clinic.id} clinic={clinic} />
          ))}

          {clinics.hasNextPage ? (
            <Button
              title={`Show more (${(first?.total ?? 0) - items.length} left)`}
              variant="secondary"
              fullWidth={false}
              loading={clinics.isFetchingNextPage}
              onPress={() => void clinics.fetchNextPage()}
            />
          ) : null}
          {clinics.isError && first ? (
            <Alert tone="error">{errorText(clinics.error, "More clinics could not be loaded.")}</Alert>
          ) : null}
          {first ? (
            <Text variant="small" tone="textMuted">
              {`Source: ${first.source}, collected ${collectedLabel(first.collected_on)}. Ratings are Google's, not Nora's. Distances are straight lines, not road distances. Listings can be out of date: phone first.`}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

function ClinicCard({ clinic }: { clinic: ClinicListing }) {
  const link = clinic.phone ? dialLink(clinic.phone) : null;
  return (
    <Card>
      <Text variant="bodyMedium">{clinic.name}</Text>
      <View style={styles.badges}>
        <Badge label="Unverified · not on Nora" tone="warning" />
      </View>
      <Text variant="small" tone="textMuted">
        {clinic.specialty_label}
      </Text>
      {clinic.address ? (
        <Text variant="small" tone="textMuted">
          {clinic.address}
        </Text>
      ) : null}
      <Text variant="small">{clinic.distance}</Text>
      <Text variant="small">{googleRatingLabel(clinic)}</Text>
      {/* No handler on purpose: a listing has no account here, so nothing is ever sent for it. */}
      <Button title={NOT_CONNECTED_LABEL} variant="secondary" disabled />
      {link ? (
        <Button
          title={`Call ${clinic.phone}`}
          variant="secondary"
          fullWidth={false}
          onPress={() => {
            if (link) void Linking.openURL(link);
          }}
        />
      ) : (
        <Text variant="small" tone="textMuted">
          No phone listed
        </Text>
      )}
      <Button
        title="Open in Google Maps"
        variant="ghost"
        fullWidth={false}
        accessibilityHint="Opens Google Maps outside the app"
        onPress={() => void openWebUrl(clinicMapsUrl(clinic))}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.sm },
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  badges: { flexDirection: "row", gap: Spacing.xs },
  join: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: Spacing.xs },
});
