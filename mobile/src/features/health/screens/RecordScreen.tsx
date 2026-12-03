import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  DateField,
  EmptyState,
  Input,
  Screen,
  SegmentedControl,
  Text,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { isPastDate } from "@/features/auth/validation";
import { useApi } from "@/session/session";
import { healthApi } from "../api";
import { formatDay } from "../format";
import { keys, useHealthOptions, useHealthRecord, useRefresh } from "../queries";
import type { HealthEntry, HealthKind } from "../types";

export const KIND_LABEL: Record<HealthKind, { plural: string; single: string }> = {
  allergy: { plural: "Allergies", single: "Allergy" },
  chronic_condition: { plural: "Long-term conditions", single: "Long-term condition" },
  diagnosis: { plural: "Diagnoses", single: "Diagnosis" },
  family_history: { plural: "Family history", single: "Family history" },
};
const KINDS = Object.keys(KIND_LABEL) as HealthKind[];
const SEVERITIES = [
  { value: "mild", label: "Mild" },
  { value: "moderate", label: "Moderate" },
  { value: "severe", label: "Severe" },
] as const;

/** Why a word the medication check does not know is still worth saving. Family history is never read by the check. */
export function checkNote(entry: Pick<HealthEntry, "kind" | "recognised">): string | null {
  if (entry.kind === "family_history") return "Not used in the medicine check.";
  return entry.recognised ? null : "Saved, but the medicine check cannot use this word yet.";
}

export function RecordScreen() {
  const query = useHealthRecord();
  const [adding, setAdding] = useState(false);
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Text variant="small" tone="textMuted">
        Allergies and long-term conditions are used by the medicine check. Your doctor can see them only with your
        one-time code.
      </Text>
      {adding ? (
        <AddEntryForm onDone={() => setAdding(false)} />
      ) : (
        <Button title="Add to my record" onPress={() => setAdding(true)} />
      )}
      <Async query={query}>{(entries) => <Groups entries={entries} />}</Async>
    </Screen>
  );
}

function Groups({ entries }: { entries: HealthEntry[] }) {
  return (
    <>
      {KINDS.map((kind) => {
        const rows = entries.filter((entry) => entry.kind === kind);
        return (
          <View
            key={kind}
            style={styles.group}
            accessibilityRole="summary"
            accessibilityLabel={KIND_LABEL[kind].plural}
          >
            <Text variant="title" accessibilityRole="header">
              {KIND_LABEL[kind].plural}
            </Text>
            {rows.length === 0 ? (
              <Text tone="textMuted">None recorded</Text>
            ) : (
              rows.map((entry) => <EntryCard key={entry.id} entry={entry} />)
            )}
          </View>
        );
      })}
      {entries.length === 0 ? (
        <EmptyState
          icon="medkit-outline"
          title="Nothing recorded yet"
          description="Add an allergy or a long-term condition so the medicine check can use it."
        />
      ) : null}
    </>
  );
}

function EntryCard({ entry }: { entry: HealthEntry }) {
  const api = useApi();
  const refresh = useRefresh();
  const change = useMutation({
    mutationFn: () =>
      healthApi.changeHealthEntry(api, entry.id, { status: entry.status === "active" ? "resolved" : "active" }),
    onSuccess: () => refresh(keys.record),
  });
  const remove = useMutation({
    mutationFn: () => healthApi.removeHealthEntry(api, entry.id),
    onSuccess: () => refresh(keys.record),
  });
  const note = checkNote(entry);

  function confirmRemove() {
    NativeAlert.alert("Remove from your record?", entry.name, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate() },
    ]);
  }

  return (
    <Card>
      <Text variant="bodyMedium">{entry.name}</Text>
      <View style={styles.badges}>
        {entry.severity ? (
          <Badge
            label={entry.severity}
            tone={entry.severity === "severe" ? "danger" : entry.severity === "moderate" ? "warning" : "neutral"}
          />
        ) : null}
        {entry.status === "resolved" ? <Badge label="Resolved" tone="neutral" /> : null}
        {entry.added_by_role === "doctor" ? (
          <Badge label={`Added by ${entry.added_by_name ?? "your doctor"}`} tone="info" />
        ) : null}
      </View>
      {entry.since ? <Text variant="small" tone="textMuted">{`Since ${formatDay(entry.since)}`}</Text> : null}
      {entry.note ? <Text variant="small">{entry.note}</Text> : null}
      {note ? (
        <Text variant="small" tone="textMuted">
          {note}
        </Text>
      ) : null}
      {change.isError || remove.isError ? <Alert tone="error">{errorText(change.error ?? remove.error)}</Alert> : null}
      <View style={styles.actions}>
        <Button
          title={entry.status === "active" ? "Mark as resolved" : "Mark as active again"}
          variant="secondary"
          fullWidth={false}
          onPress={() => change.mutate()}
          loading={change.isPending}
        />
        <Button title="Remove" variant="danger" fullWidth={false} onPress={confirmRemove} loading={remove.isPending} />
      </View>
    </Card>
  );
}

export function validateEntry(form: { name: string; since: string }, today = new Date()) {
  const errors: { name?: string; since?: string } = {};
  if (!form.name.trim()) errors.name = "Enter a name.";
  if (form.since && !isPastDate(form.since, today)) errors.since = "Enter a date that is not in the future.";
  return errors;
}

function AddEntryForm({ onDone }: { onDone: () => void }) {
  const api = useApi();
  const refresh = useRefresh();
  const options = useHealthOptions();
  const [kind, setKind] = useState<HealthKind>("allergy");
  const [name, setName] = useState("");
  const [severity, setSeverity] = useState<"mild" | "moderate" | "severe" | "">("");
  const [since, setSince] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ name?: string; since?: string }>({});

  const add = useMutation({
    mutationFn: () =>
      healthApi.addHealthEntry(api, {
        kind,
        name: name.trim(),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(kind === "allergy" && severity ? { severity } : {}),
        ...(since ? { since } : {}),
      }),
    onSuccess: async () => {
      await refresh(keys.record);
      onDone();
    },
  });

  const pool =
    kind === "allergy"
      ? (options.data?.allergies ?? [])
      : kind === "chronic_condition"
        ? (options.data?.conditions ?? [])
        : [];
  const typed = name.trim().toLowerCase();
  const suggestions =
    typed.length >= 1
      ? pool.filter((option) => option.toLowerCase().includes(typed) && option.toLowerCase() !== typed).slice(0, 6)
      : [];

  function submit() {
    const found = validateEntry({ name, since });
    setErrors(found);
    if (Object.keys(found).length === 0) add.mutate();
  }

  return (
    <Card accessibilityLabel="Add to my record">
      <Text variant="title">Add to my record</Text>
      <View style={styles.chips}>
        {KINDS.map((option) => (
          <Chip
            key={option}
            label={KIND_LABEL[option].single}
            selected={kind === option}
            onPress={() => setKind(option)}
          />
        ))}
      </View>
      {kind === "family_history" ? (
        <Text variant="small" tone="textMuted">
          {`A relative's condition, for example "diabetes in my mother". It is not used in the medicine check.`}
        </Text>
      ) : null}
      <Input
        label="Name"
        value={name}
        onChangeText={(v) => (setName(v), setErrors((e) => ({ ...e, name: undefined })))}
        error={errors.name}
        autoCapitalize="sentences"
      />
      {suggestions.length > 0 ? (
        <View style={styles.chips}>
          {suggestions.map((suggestion) => (
            <Chip key={suggestion} label={suggestion} onPress={() => setName(suggestion)} />
          ))}
        </View>
      ) : null}
      {kind === "allergy" ? (
        <SegmentedControl
          label="How strong is the reaction?"
          options={[...SEVERITIES]}
          value={severity}
          onChange={setSeverity}
        />
      ) : null}
      <DateField label="Since (optional)" value={since} onChange={setSince} error={errors.since} />
      <Input label="Note (optional)" value={note} onChangeText={setNote} multiline />
      {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
      <Button title="Add to the record" onPress={submit} loading={add.isPending} />
      <Button title="Cancel" variant="ghost" onPress={onDone} />
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
