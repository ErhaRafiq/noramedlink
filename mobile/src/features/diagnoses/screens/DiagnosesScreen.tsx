import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { RichNotes } from "../RichNotes";
import { useMyDiagnoses } from "../queries";
import type { PatientDiagnosis } from "../types";

const SEVERITY = { mild: "Mild", moderate: "Moderate", severe: "Severe" } as const;

function day(value: string | null) {
  return value
    ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
    : "";
}

/** What the patient's doctors wrote for them: a plain summary first, the detail one tap away. Drafts never appear here. */
export function DiagnosesScreen() {
  const list = useMyDiagnoses();
  const pull = usePullRefresh(() => list.refetch());
  const items = list.data?.items ?? [];
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      {list.isPending ? (
        <View style={styles.group}>
          <Skeleton height={120} />
          <Skeleton height={120} />
        </View>
      ) : list.isError ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your diagnoses could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="clipboard-outline"
          title="No diagnoses yet"
          description="When a doctor shares a diagnosis with you, it appears here."
        />
      ) : (
        items.map((d) => <DiagnosisCard key={d.id} item={d} />)
      )}
    </Screen>
  );
}

function DiagnosisCard({ item }: { item: PatientDiagnosis }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const v = item.current;
  return (
    <Card accessibilityLabel={`Diagnosis: ${v.title}`}>
      <View style={styles.row}>
        <Badge
          label={SEVERITY[v.severity]}
          tone={v.severity === "severe" ? "danger" : v.severity === "moderate" ? "warning" : "neutral"}
        />
        {item.status === "resolved" ? <Badge label="Resolved" tone="success" /> : null}
        {item.is_new ? <Badge label="New" tone="info" /> : null}
      </View>
      <Text variant="title" accessibilityRole="header">
        {v.title}
      </Text>
      <Text variant="small" tone="textMuted">
        {`${item.doctor_name} · ${day(item.published_at)}`}
      </Text>
      <Text>{v.patient_summary}</Text>
      {open ? (
        <View style={styles.group}>
          <RichNotes doc={v.notes_doc} />
          {v.symptoms.length > 0 ? <Text>{`Symptoms: ${v.symptoms.join(", ")}`}</Text> : null}
          {v.advice ? <Text>{`Advice: ${v.advice}`}</Text> : null}
          {v.follow_up_date ? <Text>{`Follow-up: ${day(v.follow_up_date)}`}</Text> : null}
          {item.medicines.map((m) => (
            <View key={m.id} style={styles.group}>
              <Text variant="label">{`Medicines from ${m.doctor_name}`}</Text>
              {m.items.map((it, i) => (
                <Text key={i}>{`${it.medicine} · ${[it.how_to_take, it.duration].filter(Boolean).join(" · ")}`}</Text>
              ))}
            </View>
          ))}
          {item.medicines.length > 0 ? (
            <Button
              title="Set medicine reminders"
              variant="secondary"
              fullWidth={false}
              onPress={() => router.push("/health/medicines")}
            />
          ) : null}
          <Text variant="caption" tone="textMuted">
            {item.note}
          </Text>
        </View>
      ) : null}
      <Button
        title={open ? "Show less" : "Read more"}
        variant="secondary"
        fullWidth={false}
        onPress={() => setOpen((o) => !o)}
      />
      {item.doctor_id ? (
        <Button
          title="Book a follow-up"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push(`/doctors/${item.doctor_id}`)}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  row: { flexDirection: "row", gap: Spacing.sm, flexWrap: "wrap" },
});
