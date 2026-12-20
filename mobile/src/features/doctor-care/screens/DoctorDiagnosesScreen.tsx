import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import {
  Alert,
  Badge,
  Button,
  Card,
  DateField,
  EmptyState,
  Input,
  Screen,
  SegmentedControl,
  Skeleton,
  Text,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { notesDoc, type Severity } from "../api";
import { useDiagnosisActions, useDoctorDiagnoses } from "../queries";

/** Diagnoses the doctor writes for a patient. The summary is written by the doctor; nothing here is suggested by a rule or a model. */
export function DoctorDiagnosesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const patientId = Number(id);
  const list = useDoctorDiagnoses(patientId);
  const actions = useDiagnosisActions(patientId);
  const pull = usePullRefresh(() => list.refetch());
  const [writing, setWriting] = useState(false);
  const items = list.data?.items ?? [];

  function confirmResolve(diagnosisId: number) {
    NativeAlert.alert("Mark as resolved?", "The patient will see it as resolved.", [
      { text: "Keep open", style: "cancel" },
      { text: "Resolve", onPress: () => actions.resolve.mutate(diagnosisId) },
    ]);
  }

  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      {writing ? (
        <DiagnosisForm
          busy={actions.create.isPending}
          error={actions.create.isError ? errorText(actions.create.error, "The diagnosis could not be saved.") : null}
          onCancel={() => setWriting(false)}
          onSave={(input) => actions.create.mutate(input, { onSuccess: () => setWriting(false) })}
        />
      ) : (
        <Button title="Write a diagnosis" fullWidth={false} onPress={() => setWriting(true)} />
      )}
      {list.isPending ? (
        <Skeleton height={100} />
      ) : list.isError ? (
        <Alert tone="error">{errorText(list.error, "Diagnoses could not be loaded.")}</Alert>
      ) : items.length === 0 ? (
        <EmptyState
          icon="clipboard-outline"
          title="No diagnoses yet"
          description="Write one and publish it to share it with the patient."
        />
      ) : (
        items.map((d) => (
          <Card key={d.id} accessibilityLabel={`Diagnosis: ${d.current.title}`}>
            <View style={styles.row}>
              <Badge
                label={
                  d.status === "draft"
                    ? "Draft, only you see it"
                    : d.status === "published"
                      ? "Shared with the patient"
                      : "Resolved"
                }
                tone={d.status === "published" ? "info" : "neutral"}
              />
              <Badge label={d.current.severity} />
            </View>
            <Text variant="title">{d.current.title}</Text>
            <Text variant="small" tone="textMuted">
              {d.doctor_name}
            </Text>
            <Text>{d.current.patient_summary}</Text>
            {d.mine && d.status === "draft" ? (
              <Button
                title="Publish to patient"
                fullWidth={false}
                loading={actions.publish.isPending}
                onPress={() => actions.publish.mutate(d.id)}
              />
            ) : null}
            {d.mine && d.status === "published" ? (
              <Button
                title="Mark resolved"
                variant="secondary"
                fullWidth={false}
                onPress={() => confirmResolve(d.id)}
              />
            ) : null}
          </Card>
        ))
      )}
      {actions.publish.isError ? (
        <Alert tone="error">{errorText(actions.publish.error, "It could not be published.")}</Alert>
      ) : null}
      {actions.resolve.isError ? (
        <Alert tone="error">{errorText(actions.resolve.error, "It could not be resolved.")}</Alert>
      ) : null}
    </Screen>
  );
}

function DiagnosisForm({
  busy,
  error,
  onCancel,
  onSave,
}: {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (input: Parameters<ReturnType<typeof useDiagnosisActions>["create"]["mutate"]>[0]) => void;
}) {
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState<Severity | "">("mild");
  const [summary, setSummary] = useState("");
  const [notes, setNotes] = useState("");
  const [advice, setAdvice] = useState("");
  const [symptoms, setSymptoms] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function save(publish: boolean) {
    if (title.trim().length < 2 || summary.trim().length < 3 || !severity) {
      setProblem("Add a condition, a severity and a short summary the patient can understand.");
      return;
    }
    setProblem(null);
    onSave({
      title: title.trim(),
      icd_code: null,
      severity,
      patient_summary: summary.trim(),
      notes_doc: notesDoc(notes),
      symptoms: symptoms
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      advice: advice.trim() || null,
      follow_up_date: followUp || null,
      prescription_ids: [],
      publish,
    });
  }

  return (
    <Card accessibilityLabel="Write a diagnosis">
      <Text variant="title">New diagnosis</Text>
      <Input label="Condition or title" value={title} onChangeText={setTitle} />
      <SegmentedControl<Severity>
        label="Severity"
        value={severity}
        onChange={setSeverity}
        options={[
          { value: "mild", label: "Mild" },
          { value: "moderate", label: "Moderate" },
          { value: "severe", label: "Severe" },
        ]}
      />
      <Input
        label="What this means for you (written for the patient)"
        value={summary}
        onChangeText={setSummary}
        multiline
      />
      <Input label="Detailed notes" value={notes} onChangeText={setNotes} multiline helper="One paragraph per line." />
      <Input label="Symptoms" value={symptoms} onChangeText={setSymptoms} helper="Separate with commas." />
      <Input label="Lifestyle advice" value={advice} onChangeText={setAdvice} multiline />
      <DateField label="Follow-up date" value={followUp} onChange={setFollowUp} maximumDate={new Date(2100, 0, 1)} />
      {problem || error ? <Alert tone="error">{problem ?? error ?? ""}</Alert> : null}
      <View style={styles.row}>
        <Button title="Publish to patient" fullWidth={false} loading={busy} onPress={() => save(true)} />
        <Button
          title="Save as draft"
          variant="secondary"
          fullWidth={false}
          disabled={busy}
          onPress={() => save(false)}
        />
        <Button title="Cancel" variant="ghost" fullWidth={false} disabled={busy} onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: Spacing.sm, flexWrap: "wrap" } });
