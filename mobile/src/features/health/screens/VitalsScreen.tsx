import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { TrendChart } from "@/components/charts/TrendChart";
import { Alert, Button, Card, Input, Screen, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { healthApi } from "../api";
import { formatDay, formatTime } from "../format";
import { keys, useRefresh, useVitals } from "../queries";
import type { PatientVitals } from "../types";
import {
  latestVitals,
  parsePressure,
  parseSugar,
  validateVitals,
  vitalsPayload,
  vitalsTrend,
  type VitalsErrors,
  type VitalsForm,
} from "../vitals";

export function VitalsScreen() {
  const query = useVitals();
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Text variant="small" tone="textMuted">
        Your own readings. The app shows them and their trend; it does not tell you whether a reading is healthy. Ask
        your doctor.
      </Text>
      <AddVitals />
      <Async query={query}>{(history) => <Readings history={history} />}</Async>
    </Screen>
  );
}

const EMPTY: VitalsForm = { systolic: "", diastolic: "", sugar: "" };

function AddVitals() {
  const api = useApi();
  const refresh = useRefresh();
  const [form, setForm] = useState<VitalsForm>(EMPTY);
  const [errors, setErrors] = useState<VitalsErrors>({});
  const [saved, setSaved] = useState(false);

  const add = useMutation({
    mutationFn: () => healthApi.addVitals(api, vitalsPayload(form)),
    onSuccess: async () => {
      await refresh(keys.vitals);
      setForm(EMPTY);
      setSaved(true);
    },
  });

  function set(name: keyof VitalsForm, value: string) {
    setForm((current) => ({ ...current, [name]: value.replace(/[^\d.]/g, "") }));
    setSaved(false);
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function submit() {
    const found = validateVitals(form);
    setErrors(found);
    if (Object.keys(found).length === 0) add.mutate();
  }

  return (
    <Card accessibilityLabel="Add a reading">
      <Text variant="title">Add a reading</Text>
      <View style={styles.pair}>
        <View style={styles.grow}>
          <Input
            label="Upper (systolic)"
            value={form.systolic}
            onChangeText={(v) => set("systolic", v)}
            error={errors.systolic}
            keyboardType="number-pad"
            maxLength={3}
            helper="mmHg"
          />
        </View>
        <View style={styles.grow}>
          <Input
            label="Lower (diastolic)"
            value={form.diastolic}
            onChangeText={(v) => set("diastolic", v)}
            error={errors.diastolic}
            keyboardType="number-pad"
            maxLength={3}
            helper="mmHg"
          />
        </View>
      </View>
      <Input
        label="Sugar level"
        value={form.sugar}
        onChangeText={(v) => set("sugar", v)}
        error={errors.sugar}
        keyboardType="decimal-pad"
        helper="mg/dL"
      />
      {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
      {saved ? <Alert tone="success">Reading saved.</Alert> : null}
      <Button title="Save reading" onPress={submit} loading={add.isPending} />
    </Card>
  );
}

function Readings({ history }: { history: PatientVitals[] }) {
  if (history.length === 0) {
    return (
      <Card>
        <Text tone="textMuted">No readings yet. Your first reading will appear here with a chart.</Text>
      </Card>
    );
  }
  const trend = vitalsTrend(history);
  const latest = latestVitals(history);
  const pressure = latest ? parsePressure(latest.blood_pressure) : null;
  const sugar = latest ? parseSugar(latest.sugar_level) : null;
  const labels = trend.map((point) => point.label);
  return (
    <>
      {latest ? (
        <Card>
          <Text variant="title">Latest</Text>
          <Text
            variant="small"
            tone="textMuted"
          >{`${formatDay(latest.created_at)}, ${formatTime(latest.created_at)}`}</Text>
          <Text>{`Blood pressure: ${pressure ? `${pressure[0]}/${pressure[1]} mmHg` : latest.blood_pressure}`}</Text>
          <Text>{`Sugar level: ${sugar !== null ? `${sugar} mg/dL` : latest.sugar_level}`}</Text>
        </Card>
      ) : null}
      {trend.length >= 2 ? (
        <>
          <Card>
            <TrendChart
              title="Blood pressure"
              unit="mmHg"
              labels={labels}
              series={[
                { name: "Upper", values: trend.map((p) => p.systolic), tone: "primary" },
                { name: "Lower", values: trend.map((p) => p.diastolic), tone: "muted" },
              ]}
              summary={`Blood pressure over the last ${trend.length} readings. Latest ${pressure ? `${pressure[0]} over ${pressure[1]}` : "not readable"}.`}
            />
          </Card>
          <Card>
            <TrendChart
              title="Sugar level"
              unit="mg/dL"
              labels={labels}
              series={[{ name: "Sugar", values: trend.map((p) => p.sugar), tone: "primary" }]}
              summary={`Sugar level over the last ${trend.length} readings. Latest ${sugar ?? "not readable"}.`}
            />
          </Card>
        </>
      ) : null}
      <View style={styles.list}>
        <Text variant="title" accessibilityRole="header">
          Recent readings
        </Text>
        {history.map((entry) => (
          <Card key={entry.id}>
            <Text variant="bodyMedium">{formatDay(entry.created_at)}</Text>
            <Text variant="small">{`BP ${entry.blood_pressure} · Sugar ${entry.sugar_level}`}</Text>
          </Card>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: Spacing.md },
  grow: { flex: 1 },
  list: { gap: Spacing.sm },
});
