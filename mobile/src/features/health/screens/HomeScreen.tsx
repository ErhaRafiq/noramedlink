import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Badge, Card, Screen, ScreenHeader, Section, Skeleton, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { BellIcon } from "@/features/notifications/BellIcon";
import { EmailVerifyNotice } from "@/features/auth/AccountNotices";
import { NextAppointmentCard } from "@/features/care/components/NextAppointmentCard";
import { HealthFlagsCard } from "@/features/reports/components/HealthFlagsCard";
import { useUser } from "@/session/session";
import { firstName, formatDay } from "../format";
import { useBodySummary, useHealthRecord, useRemindersToday, useVitals } from "../queries";
import { latestVitals, parsePressure, parseSugar } from "../vitals";

function Kpi({
  label,
  value,
  caption,
  loading,
  failed,
  onPress,
}: {
  label: string;
  value: string;
  caption?: string;
  loading: boolean;
  failed: boolean;
  onPress: () => void;
}) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${failed ? "could not be loaded" : value}${caption ? `. ${caption}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.kpi,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Text variant="small" tone="textMuted">
        {label}
      </Text>
      {loading ? (
        <Skeleton height={26} width="70%" />
      ) : (
        <Text variant="title" tone={failed ? "textMuted" : "text"}>
          {failed ? "–" : value}
        </Text>
      )}
      {caption && !loading ? (
        <Text variant="caption" tone="textMuted">
          {failed ? "Could not load" : caption}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function HomeScreen() {
  const user = useUser();
  const router = useRouter();
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const vitals = useVitals();
  const body = useBodySummary();
  const today = useRemindersToday();
  const record = useHealthRecord();

  const latest = vitals.data ? latestVitals(vitals.data) : null;
  const pressure = latest ? parsePressure(latest.blood_pressure) : null;
  const sugar = latest ? parseSugar(latest.sugar_level) : null;
  const toTake = (today.data ?? []).filter((dose) => dose.status === "UPCOMING" || dose.status === "DUE_NOW").length;
  const due = (today.data ?? []).some((dose) => dose.status === "DUE_NOW");
  const allergies = (record.data ?? []).filter((entry) => entry.kind === "allergy" && entry.status === "active");

  async function refresh() {
    setRefreshing(true);
    await client.invalidateQueries();
    setRefreshing(false);
  }

  return (
    <Screen sensitive refresh={{ refreshing, onRefresh: refresh }}>
      <ScreenHeader
        title={`Hello, ${firstName(user.full_name)}`}
        subtitle="Here is your day."
        trailing={<BellIcon />}
      />
      <EmailVerifyNotice />

      <Section title="Coming up">
        <NextAppointmentCard />
        <HealthFlagsCard compact />
      </Section>

      <Section title="Health snapshot">
        <View style={styles.grid}>
          <Kpi
            label="Blood pressure"
            value={pressure ? `${pressure[0]}/${pressure[1]}` : latest ? latest.blood_pressure : "No reading"}
            caption={latest ? `mmHg · ${formatDay(latest.created_at)}` : "Add a reading"}
            loading={vitals.isPending}
            failed={vitals.isError}
            onPress={() => router.push("/health/vitals")}
          />
          <Kpi
            label="Sugar level"
            value={sugar !== null ? String(sugar) : latest ? latest.sugar_level : "No reading"}
            caption={latest ? `mg/dL · ${formatDay(latest.created_at)}` : "Add a reading"}
            loading={vitals.isPending}
            failed={vitals.isError}
            onPress={() => router.push("/health/vitals")}
          />
          <Kpi
            label="BMI"
            value={body.data?.bmi ? String(body.data.bmi) : "Not available"}
            caption={body.data?.bmi ? "kg/m²" : "Needs weight and height"}
            loading={body.isPending}
            failed={body.isError}
            onPress={() => router.push("/health/body")}
          />
          <Kpi
            label="Medicines today"
            value={today.data ? (toTake === 0 ? "None to take" : `${toTake} to take`) : "–"}
            caption={due ? "One is due now" : undefined}
            loading={today.isPending}
            failed={today.isError}
            onPress={() => router.push("/health/medicines")}
          />
        </View>
      </Section>

      <Section title="Allergies">
        <Card accessibilityLabel="Allergies">
          {record.isPending ? (
            <Skeleton height={20} width="50%" />
          ) : record.isError ? (
            <Text variant="small" tone="textMuted">
              Could not load your allergies.
            </Text>
          ) : allergies.length === 0 ? (
            <Text variant="small" tone="textMuted">
              None recorded. Add any allergy so the medicine check can use it.
            </Text>
          ) : (
            <View style={styles.badges}>
              {allergies.map((entry) => (
                <Badge
                  key={entry.id}
                  label={entry.severity ? `${entry.name} (${entry.severity})` : entry.name}
                  tone={entry.severity === "severe" ? "danger" : "warning"}
                />
              ))}
            </View>
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Open my health record"
            onPress={() => router.push("/health/record")}
            hitSlop={8}
            style={styles.link}
          >
            <Text variant="label" tone="primary">
              Open my health record
            </Text>
          </Pressable>
        </Card>
      </Section>

      <Text variant="caption" tone="textMuted" style={styles.note}>
        Nora MedLink is advisory and not a diagnosis. In an emergency call 1122.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  link: { minHeight: 44, justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.md },
  kpi: {
    flexGrow: 1,
    flexBasis: "45%",
    borderWidth: 1,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    gap: Spacing.xs,
    minHeight: 104,
  },
  note: { textAlign: "center" },
});
