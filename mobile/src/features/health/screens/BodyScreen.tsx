import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { TrendChart } from "@/components/charts/TrendChart";
import { Alert, Badge, Button, Card, DateField, Input, Screen, SegmentedControl, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { healthApi } from "../api";
import { bodyPayload, BMI_EXPLAINER, PREGNANCY_LABEL, validateBody, type BodyErrors, type BodyForm } from "../body";
import { formatDay, formatShortDay } from "../format";
import { keys, useBodyHistory, useBodySummary, useProfile, useRefresh } from "../queries";
import type { BodyMeasurement, BodySummary, PregnancyStatus, PregnancyState } from "../types";

export function BodyScreen() {
  const summary = useBodySummary();
  const history = useBodyHistory();
  const profile = useProfile();
  const female = profile.data?.patient?.gender?.toLowerCase() === "female";
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Async query={summary}>{(data) => <BmiCard summary={data} />}</Async>
      {female && profile.data?.patient?.pregnancy ? <PregnancyCard state={profile.data.patient.pregnancy} /> : null}
      <AddMeasurement />
      <Async query={history}>{(page) => <History rows={page.items} />}</Async>
    </Screen>
  );
}

function BmiCard({ summary }: { summary: BodySummary }) {
  return (
    <Card>
      <Text variant="title">Weight, height and BMI</Text>
      <View style={styles.bmi}>
        <Text variant="heading" accessibilityLabel={summary.bmi ? `BMI ${summary.bmi}` : "BMI not available"}>
          {summary.bmi ? summary.bmi : "–"}
        </Text>
        <Text tone="textMuted">kg/m²</Text>
      </View>
      {!summary.bmi ? <Text tone="textMuted">{summary.bmi_note ?? "BMI needs a weight and a height."}</Text> : null}
      <Text variant="small">
        {summary.weight
          ? `Weight: ${summary.weight.value} kg (${formatDay(summary.weight.measured_on)})`
          : "Weight: not recorded"}
      </Text>
      <Text variant="small">
        {summary.height
          ? `Height: ${summary.height.value} cm (${formatDay(summary.height.measured_on)})`
          : "Height: not recorded"}
      </Text>
      <Text variant="caption" tone="textMuted">
        {BMI_EXPLAINER}
      </Text>
    </Card>
  );
}

function PregnancyCard({ state }: { state: PregnancyState }) {
  const api = useApi();
  const refresh = useRefresh();
  const set = useMutation({
    mutationFn: (status: PregnancyStatus) => healthApi.setPregnancyStatus(api, status),
    onSuccess: () => refresh(keys.profile),
  });
  const options = [
    { value: "pregnant", label: PREGNANCY_LABEL.pregnant },
    { value: "not_pregnant", label: PREGNANCY_LABEL.not_pregnant },
    { value: "not_recorded", label: PREGNANCY_LABEL.not_recorded },
  ] as const;
  return (
    <Card>
      <Text variant="title">Pregnancy</Text>
      <Text variant="small" tone="textMuted">
        Doctors read your BMI differently during pregnancy. Update it when it changes.
      </Text>
      {state.expired ? (
        <Alert tone="warning">{`"Pregnant" was recorded more than ${state.max_months} months ago, so it counts as not recorded. Please update it.`}</Alert>
      ) : null}
      <SegmentedControl
        label="Pregnancy status"
        options={[...options]}
        value={state.expired ? "not_recorded" : state.status}
        onChange={(status) => set.mutate(status)}
      />
      {state.set_on ? <Text variant="caption" tone="textMuted">{`Last set ${formatDay(state.set_on)}`}</Text> : null}
      {set.isError ? <Alert tone="error">{errorText(set.error)}</Alert> : null}
    </Card>
  );
}

const EMPTY: BodyForm = { weight: "", unit: "kg", height: "", date: "" };

function AddMeasurement() {
  const api = useApi();
  const refresh = useRefresh();
  const [form, setForm] = useState<BodyForm>(EMPTY);
  const [errors, setErrors] = useState<BodyErrors>({});
  const [saved, setSaved] = useState(false);

  const add = useMutation({
    mutationFn: () => healthApi.addBodyMeasurement(api, bodyPayload(form)),
    onSuccess: async () => {
      await refresh(keys.bodySummary, keys.bodyHistory, keys.profile);
      setForm(EMPTY);
      setSaved(true);
    },
  });

  function set<K extends keyof BodyForm>(name: K, value: BodyForm[K]) {
    setForm((current) => ({ ...current, [name]: value }));
    setSaved(false);
    setErrors((current) => ({ ...current, [name]: undefined, form: undefined }));
  }

  function submit() {
    const found = validateBody(form);
    setErrors(found);
    if (Object.keys(found).length === 0) add.mutate();
  }

  return (
    <Card accessibilityLabel="Add a reading">
      <Text variant="title">Add a reading</Text>
      <Text variant="small" tone="textMuted">
        A weight, a height, or both. Leave the date empty for today.
      </Text>
      <SegmentedControl
        label="Weight unit"
        options={[
          { value: "kg", label: "kg" },
          { value: "lb", label: "lb" },
        ]}
        value={form.unit}
        onChange={(unit) => set("unit", unit)}
      />
      <Input
        label={`Weight (${form.unit})`}
        value={form.weight}
        onChangeText={(v) => set("weight", v)}
        error={errors.weight}
        keyboardType="decimal-pad"
      />
      <Input
        label="Height (cm)"
        value={form.height}
        onChangeText={(v) => set("height", v)}
        error={errors.height}
        keyboardType="decimal-pad"
      />
      <DateField label="Date (optional)" value={form.date} onChange={(v) => set("date", v)} error={errors.date} />
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}
      {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
      {saved ? <Alert tone="success">Reading saved.</Alert> : null}
      <Button title="Save reading" onPress={submit} loading={add.isPending} />
    </Card>
  );
}

function History({ rows }: { rows: BodyMeasurement[] }) {
  const weights = [...rows]
    .filter((r) => r.weight_kg !== null)
    .sort((a, b) => a.measured_on.localeCompare(b.measured_on))
    .slice(-20);
  return (
    <>
      {weights.length >= 2 ? (
        <Card>
          <TrendChart
            title="Weight"
            unit="kg"
            labels={weights.map((w) => formatShortDay(w.measured_on))}
            series={[{ name: "Weight", values: weights.map((w) => w.weight_kg), tone: "primary" }]}
            summary={`Weight over the last ${weights.length} readings. Latest ${weights[weights.length - 1].weight_kg} kilograms on ${formatDay(weights[weights.length - 1].measured_on)}.`}
          />
        </Card>
      ) : null}
      <View style={styles.list}>
        <Text variant="title" accessibilityRole="header">
          History
        </Text>
        {rows.length === 0 ? (
          <Text tone="textMuted">No readings yet.</Text>
        ) : (
          rows.map((row) => <HistoryRow key={row.id} row={row} />)
        )}
      </View>
    </>
  );
}

function HistoryRow({ row }: { row: BodyMeasurement }) {
  const api = useApi();
  const refresh = useRefresh();
  const remove = useMutation({
    mutationFn: () => healthApi.removeBodyMeasurement(api, row.id),
    onSuccess: () => refresh(keys.bodySummary, keys.bodyHistory, keys.profile),
  });
  const own = row.added_by_role === "patient";
  const parts = [
    row.weight_kg !== null ? `${row.weight_kg} kg` : null,
    row.height_cm !== null ? `${row.height_cm} cm` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  function confirm() {
    NativeAlert.alert("Remove this reading?", `${formatDay(row.measured_on)}: ${parts}`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate() },
    ]);
  }

  return (
    <Card>
      <Text variant="bodyMedium">{formatDay(row.measured_on)}</Text>
      <Text>{parts}</Text>
      {!own ? <Badge label={`Added by ${row.added_by_name ?? "your doctor"}`} tone="info" /> : null}
      {remove.isError ? <Alert tone="error">{errorText(remove.error)}</Alert> : null}
      {own ? (
        <Button title="Remove" variant="danger" fullWidth={false} onPress={confirm} loading={remove.isPending} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  bmi: { flexDirection: "row", alignItems: "baseline", gap: Spacing.sm },
  list: { gap: Spacing.sm },
});
