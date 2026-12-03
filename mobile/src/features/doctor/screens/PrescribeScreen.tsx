import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Chip, Input, Screen, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useDebounced } from "@/hooks/use-debounced";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { doctorApi } from "../api";
import { AlertCard, SafetyResult } from "../components/SafetyResult";
import { doctorKeys } from "../queries";
import type { PrescriptionItemInput } from "../types";

type Row = {
  key: number;
  medicine: string;
  dose: string;
  frequency: string;
  duration: string;
  instructions: string;
  replaced: string;
};

const MIN_JUSTIFICATION = 20;
const blank = (key: number): Row => ({
  key,
  medicine: "",
  dose: "",
  frequency: "",
  duration: "",
  instructions: "",
  replaced: "",
});

/** What the server is sent for one row: only the parts that were filled in. */
export function itemPayload(row: Row): PrescriptionItemInput {
  const item: PrescriptionItemInput = { medicine: row.medicine.trim() };
  if (row.dose.trim()) item.dose = row.dose.trim();
  if (row.frequency.trim()) item.frequency = row.frequency.trim();
  if (row.duration.trim()) item.duration = row.duration.trim();
  if (row.instructions.trim()) item.instructions = row.instructions.trim();
  if (row.replaced.trim()) item.replaced_medicine = row.replaced.trim();
  return item;
}

/**
 * Write a prescription. The patient's record is checked against fixed rules first; alerts are advice for the doctor, who
 * decides. A high-risk alert needs a written reason (at least 20 characters) before the prescription can be confirmed.
 * Changing anything after a check makes the check out of date, and confirming needs a check of what is on the screen.
 */
export function PrescribeScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const patientId = Number(id);
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const [rows, setRows] = useState<Row[]>([blank(1)]);
  const [nextKey, setNextKey] = useState(2);
  const [active, setActive] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<{ key: string; result: Awaited<ReturnType<typeof doctorApi.check>> } | null>(
    null,
  );

  const payloads = rows.map(itemPayload);
  const currentKey = JSON.stringify(payloads);
  const activeRow = rows.find((r) => r.key === active);
  const term = useDebounced(activeRow?.medicine.trim() ?? "", 300);
  const suggestions = useQuery({
    queryKey: ["doctor", "medicine-search", term],
    queryFn: ({ signal }) => doctorApi.searchMedicines(api, term, signal),
    enabled: term.length >= 2,
    staleTime: 5 * 60_000,
  });

  const fresh = checked !== null && checked.key === currentKey ? checked.result : null;
  const stale = checked !== null && fresh === null;
  const needed = fresh?.requires_justification ?? [];
  const missingReason = needed.some((a) => (reasons[a.id] ?? "").trim().length < MIN_JUSTIFICATION);
  const incomplete = rows.some((r) => r.medicine.trim().length < 2);

  const check = useMutation({
    mutationFn: () => doctorApi.check(api, patientId, payloads),
    onSuccess: (result) => setChecked({ key: currentKey, result }),
  });
  const confirm = useMutation({
    mutationFn: () =>
      doctorApi.prescribe(api, patientId, {
        items: payloads,
        overrides: needed.map((a) => ({ alert_id: a.id, justification: (reasons[a.id] ?? "").trim() })),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: doctorKeys.prescriptions(patientId) });
      router.back();
    },
  });

  function update(key: number, changes: Partial<Row>) {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  }

  return (
    <Screen sensitive edges={["left", "right"]}>
      <Text variant="heading" accessibilityRole="header">{`Prescription${name ? ` for ${name}` : ""}`}</Text>
      <Alert tone="info">
        The check is advice from fixed rules and a demo knowledge base. The doctor decides what to prescribe.
      </Alert>

      {rows.map((row, index) => (
        <Card key={row.key} accessibilityLabel={`Medicine ${index + 1}`}>
          <Text variant="label">{`Medicine ${index + 1}`}</Text>
          <Input
            label="Name"
            value={row.medicine}
            onChangeText={(v) => update(row.key, { medicine: v, replaced: v === row.medicine ? row.replaced : "" })}
            onFocus={() => setActive(row.key)}
            autoCapitalize="words"
            autoCorrect={false}
            editable={!confirm.isPending}
          />
          {active === row.key && (suggestions.data ?? []).length > 0 && term === row.medicine.trim() ? (
            <View style={styles.chips} accessibilityLabel="Suggestions">
              {(suggestions.data ?? []).slice(0, 6).map((option) => (
                <Chip
                  key={option.name}
                  label={option.name}
                  onPress={() => {
                    update(row.key, { medicine: option.name, replaced: "" });
                    setActive(null);
                  }}
                />
              ))}
            </View>
          ) : null}
          {row.replaced ? <Text variant="small" tone="textMuted">{`Replaces ${row.replaced}.`}</Text> : null}
          <Input
            label="Dose"
            value={row.dose}
            onChangeText={(v) => update(row.key, { dose: v })}
            placeholder="500 mg"
            maxLength={60}
          />
          <Input
            label="How often"
            value={row.frequency}
            onChangeText={(v) => update(row.key, { frequency: v })}
            placeholder="twice a day"
            maxLength={60}
          />
          <Input
            label="For how long"
            value={row.duration}
            onChangeText={(v) => update(row.key, { duration: v })}
            placeholder="5 days"
            maxLength={60}
          />
          <Input
            label="Instructions for the patient"
            value={row.instructions}
            onChangeText={(v) => update(row.key, { instructions: v })}
            maxLength={500}
            multiline
          />
          {rows.length > 1 ? (
            <Button
              title="Remove this medicine"
              variant="ghost"
              fullWidth={false}
              accessibilityLabel={`Remove medicine ${index + 1}`}
              onPress={() => setRows((current) => current.filter((r) => r.key !== row.key))}
            />
          ) : null}
        </Card>
      ))}
      {rows.length < 10 ? (
        <Button
          title="Add another medicine"
          variant="secondary"
          fullWidth={false}
          onPress={() => {
            setRows((current) => [...current, blank(nextKey)]);
            setNextKey(nextKey + 1);
          }}
        />
      ) : null}

      <Button title="Check for safety" onPress={() => check.mutate()} loading={check.isPending} disabled={incomplete} />
      {check.isError ? (
        <Alert tone="error">{errorText(check.error, "The check could not be done. Try again.")}</Alert>
      ) : null}
      {stale ? (
        <Alert tone="warning">The medicines changed after the check. Check again before you confirm.</Alert>
      ) : null}

      {fresh ? (
        <>
          <SafetyResult
            check={fresh}
            onUseAlternative={(original, replacement) =>
              setRows((current) =>
                current.map((r) => (r.medicine === original ? { ...r, medicine: replacement, replaced: original } : r)),
              )
            }
          />
          {needed.length > 0 ? (
            <Card accessibilityLabel="High-risk alerts that need a reason">
              <Text variant="title">A written reason is needed</Text>
              <Text tone="textMuted">
                {`Write why you are prescribing despite each high-risk alert (at least ${MIN_JUSTIFICATION} characters). It is saved with the prescription.`}
              </Text>
              {needed.map((alert) => (
                <View key={alert.id} style={styles.group}>
                  <AlertCard alert={alert} />
                  <Input
                    label={`Reason for: ${alert.title}`}
                    value={reasons[alert.id] ?? ""}
                    onChangeText={(v) => setReasons((current) => ({ ...current, [alert.id]: v }))}
                    multiline
                    maxLength={1000}
                    helper={`${(reasons[alert.id] ?? "").trim().length} of at least ${MIN_JUSTIFICATION} characters`}
                  />
                </View>
              ))}
            </Card>
          ) : null}
          <Input label="Notes (optional)" value={notes} onChangeText={setNotes} multiline maxLength={1000} />
          {confirm.isError ? (
            <Alert tone="error">{errorText(confirm.error, "The prescription could not be saved. Try again.")}</Alert>
          ) : null}
          <Button
            title="Confirm prescription"
            onPress={() => confirm.mutate()}
            loading={confirm.isPending}
            disabled={missingReason}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
