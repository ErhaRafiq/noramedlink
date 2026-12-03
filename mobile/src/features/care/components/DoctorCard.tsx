import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { Badge, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { feeText, modeLabel, ratingText } from "../logic";
import { whenText } from "../time";
import type { Doctor } from "../types";
import { Stars } from "./Stars";

/**
 * "PMDC verified" means the registration number was found active on the PMDC public register. It says the registration was
 * checked, not that the doctor is good. A seeded demo doctor carries a "demo" label: that verification was simulated.
 */
export function PmdcBadge({ doctor }: { doctor: Pick<Doctor, "pmdc_verified" | "is_demo"> }) {
  if (!doctor.pmdc_verified) return null;
  return (
    <View style={styles.badges}>
      <Badge label="PMDC verified" tone="success" />
      {doctor.is_demo ? <Badge label="demo" tone="neutral" /> : null}
    </View>
  );
}

export function DoctorCard({ doctor }: { doctor: Doctor }) {
  const router = useRouter();
  const colors = useTheme();
  const next = doctor.next_available
    ? `Next: ${whenText(doctor.next_available)}`
    : doctor.has_schedule
      ? "No open times in the next 2 weeks"
      : "No schedule published yet";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${doctor.name}, ${doctor.specialty}. ${ratingText(doctor.rating, doctor.rating_count)}. ${feeText(doctor.consultation_fee)}. ${next}.`}
      onPress={() => router.push(`/doctors/${doctor.id}`)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text variant="bodyMedium">{doctor.name}</Text>
      <Text variant="small" tone="textMuted">{`${doctor.specialty} · ${doctor.city ?? doctor.location}`}</Text>
      <View style={styles.row}>
        {doctor.rating !== null && doctor.rating_count > 0 ? <Stars value={doctor.rating} /> : null}
        <Text variant="small" tone="textMuted">
          {ratingText(doctor.rating, doctor.rating_count)}
        </Text>
      </View>
      <PmdcBadge doctor={doctor} />
      <View style={styles.badges}>
        {(doctor.consultation_modes as string[]).map((mode) => (
          <Badge key={mode} label={modeLabel(mode)} tone="info" />
        ))}
        {doctor.available_today ? <Badge label="Available today" tone="success" /> : null}
      </View>
      <View style={styles.row}>
        <Text variant="label">{feeText(doctor.consultation_fee)}</Text>
        <Text variant="small" tone="textMuted">
          {next}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.lg, gap: Spacing.xs },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: Spacing.sm },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
});
