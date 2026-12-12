import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, Switch, View } from "react-native";

import { Async } from "@/components/Async";
import { TrendChart } from "@/components/charts/TrendChart";
import { Alert, Badge, Button, Card, Chip, Input, Screen, SegmentedControl, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { formatDay, formatShortDay, formatTime } from "@/features/health/format";
import { trackerApi } from "../api";
import {
  SUGAR_CONTEXTS,
  TRACKERS,
  WINDOWS,
  describeReading,
  pressureInput,
  sugarInput,
  toneOf,
  validatePressure,
  validateSugar,
  validateWeight,
} from "../logic";
import { useRefreshTracker, useTrackerOverview, useTrackerReadings, useTrackerTrend } from "../queries";
import type { Stats, SugarContext, TrackerKind, TrackerOverview, TrackerSettings, Warning } from "../types";

/** The health tracker: blood pressure, blood sugar, weight and BMI, one tab each, with trend, history and privacy. */
export function TrackerScreen() {
  const overview = useTrackerOverview();
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Async query={overview}>{(data) => <Tracker data={data} />}</Async>
    </Screen>
  );
}

function Tracker({ data }: { data: TrackerOverview }) {
  const [kind, setKind] = useState<TrackerKind>("bp");
  return (
    <>
      {data.pregnancy_note ? <Alert tone="info">{data.pregnancy_note}</Alert> : null}
      <SegmentedControl label="Choose a tracker" options={[...TRACKERS]} value={kind} onChange={setKind} />
      {kind === "weight" ? (
        <WeightToday key="today-weight" data={data} />
      ) : (
        <ReadingToday key={`today-${kind}`} kind={kind} data={data} />
      )}
      <TrendCard key={`trend-${kind}`} kind={kind} />
      {kind !== "weight" ? <History key={`history-${kind}`} kind={kind} /> : null}
      <Text variant="caption" tone="textMuted">
        {data.advisory_note}
      </Text>
      <PrivacyCard settings={data.settings} />
    </>
  );
}

function Warnings({ warnings }: { warnings: Warning[] }) {
  return (
    <>
      {warnings.map((warning) => (
        <Alert key={warning.code} tone={warning.level === "urgent" ? "error" : "warning"}>
          {`${warning.title}. ${warning.text}`}
        </Alert>
      ))}
    </>
  );
}

function ReadingToday({ kind, data }: { kind: "bp" | "sugar"; data: TrackerOverview }) {
  const api = useApi();
  const refresh = useRefreshTracker();
  const today = data[kind];
  const [top, setTop] = useState("");
  const [bottom, setBottom] = useState("");
  const [sugar, setSugar] = useState("");
  const [context, setContext] = useState<SugarContext>("fasting");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      trackerApi.addReading(api, kind === "bp" ? pressureInput(top, bottom) : sugarInput(sugar, context)),
    onSuccess: async () => {
      setTop("");
      setBottom("");
      setSugar("");
      await refresh();
    },
  });

  function submit() {
    const problem = kind === "bp" ? validatePressure(top, bottom) : validateSugar(sugar);
    setError(problem);
    if (!problem) add.mutate();
  }

  const last = today.last;
  return (
    <Card accessibilityLabel="Today">
      <Text variant="caption" tone="textMuted">
        Today
      </Text>
      {last ? (
        <>
          <Text variant="heading">{describeReading(last)}</Text>
          <View style={styles.row}>
            {last.category ? <Badge label={last.category.label} tone={toneOf(last.category)} /> : null}
            <Text variant="small" tone="textMuted">
              {`${last.context_label ? `${last.context_label} · ` : ""}${formatDay(last.measured_at)}, ${formatTime(last.measured_at)}`}
            </Text>
          </View>
          {!today.logged_today ? (
            <Text variant="small" tone="textMuted">
              Nothing logged today yet.
            </Text>
          ) : null}
        </>
      ) : (
        <Text tone="textMuted">No readings yet. Log your first one below.</Text>
      )}
      {today.paused_note ? <Alert tone="info">{today.paused_note}</Alert> : null}
      <Warnings warnings={today.warnings} />
      {kind === "bp" ? (
        <View style={styles.pair}>
          <View style={styles.grow}>
            <Input label="Upper number (systolic)" value={top} onChangeText={setTop} keyboardType="number-pad" />
          </View>
          <View style={styles.grow}>
            <Input label="Lower number (diastolic)" value={bottom} onChangeText={setBottom} keyboardType="number-pad" />
          </View>
        </View>
      ) : (
        <>
          <Input label="Sugar (mg/dL)" value={sugar} onChangeText={setSugar} keyboardType="decimal-pad" />
          <View style={styles.chips}>
            {SUGAR_CONTEXTS.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={context === option.value}
                onPress={() => setContext(option.value)}
              />
            ))}
          </View>
        </>
      )}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
      <Button title={add.isPending ? "Saving..." : "Log now"} loading={add.isPending} onPress={submit} />
    </Card>
  );
}

function WeightToday({ data }: { data: TrackerOverview }) {
  const api = useApi();
  const refresh = useRefreshTracker();
  const weight = data.weight;
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => trackerApi.addWeight(api, Number(value)),
    onSuccess: async () => {
      setValue("");
      await refresh();
    },
  });

  function submit() {
    const problem = validateWeight(value);
    setError(problem);
    if (!problem) add.mutate();
  }

  return (
    <Card accessibilityLabel="Today">
      <Text variant="caption" tone="textMuted">
        Today
      </Text>
      {weight.last_kg !== null ? (
        <>
          <Text variant="heading">{`${weight.last_kg} kg`}</Text>
          <View style={styles.row}>
            <Text variant="small" tone="textMuted">
              {weight.bmi !== null ? `BMI ${weight.bmi}` : "Add your height to see your BMI"}
            </Text>
            {weight.band ? <Badge label={weight.band.label} tone={toneOf(weight.band)} /> : null}
          </View>
          {weight.band_note ? (
            <Text variant="small" tone="textMuted">{`BMI category: ${weight.band_note}.`}</Text>
          ) : null}
        </>
      ) : (
        <Text tone="textMuted">No weight yet. Log your first one below.</Text>
      )}
      {data.pregnant ? <Alert tone="info">BMI is paused while your profile says you are pregnant.</Alert> : null}
      <Warnings warnings={weight.warnings} />
      <Input label="Weight today (kg)" value={value} onChangeText={setValue} keyboardType="decimal-pad" />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
      <Button title={add.isPending ? "Saving..." : "Log now"} loading={add.isPending} onPress={submit} />
    </Card>
  );
}

function statLines(kind: TrackerKind, s: Stats): string[] {
  const unit = kind === "bp" ? "mmHg" : kind === "sugar" ? "mg/dL" : "kg";
  const pair = (top: number | null, bottom: number | null) =>
    top === null ? "no data" : bottom === null ? `${top} ${unit}` : `${top}/${bottom} ${unit}`;
  const diastolic = kind === "bp";
  const range =
    kind === "bp" ? "in the normal range" : kind === "sugar" ? "in the usual range" : "in the healthy BMI range";
  return [
    `Average ${pair(s.average, diastolic ? s.average_diastolic : null)}`,
    `Highest ${pair(s.highest, diastolic ? s.highest_diastolic : null)}`,
    `Lowest ${pair(s.lowest, diastolic ? s.lowest_diastolic : null)}`,
    s.percent_in_range === null ? `Share ${range}: not available` : `${s.percent_in_range} % of readings ${range}`,
  ];
}

function TrendCard({ kind }: { kind: TrackerKind }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const query = useTrackerTrend(kind, days);
  const title = kind === "bp" ? "Blood pressure" : kind === "sugar" ? "Blood sugar" : "Weight";
  return (
    <Card accessibilityLabel={`${title} trend`}>
      <Text variant="title">{`${title} trend`}</Text>
      <View style={styles.chips}>
        {WINDOWS.map((window) => (
          <Chip key={window} label={`${window} days`} selected={window === days} onPress={() => setDays(window)} />
        ))}
      </View>
      <Async query={query}>
        {(trend) =>
          trend.stats.count === 0 ? (
            <Text tone="textMuted">{`No readings in the last ${days} days.`}</Text>
          ) : (
            <>
              {trend.points.length >= 2 ? (
                <TrendChart
                  title={title}
                  unit={kind === "bp" ? "mmHg" : kind === "sugar" ? "mg/dL" : "kg"}
                  labels={trend.points.map((p) => formatShortDay(p.at))}
                  series={
                    kind === "bp"
                      ? [
                          { name: "Upper", values: trend.points.map((p) => p.systolic), tone: "primary" },
                          { name: "Lower", values: trend.points.map((p) => p.diastolic), tone: "muted" },
                        ]
                      : [{ name: title, values: trend.points.map((p) => p.value), tone: "primary" }]
                  }
                  summary={`${title} over the last ${days} days. ${trend.stats.count} readings.`}
                />
              ) : (
                <Text variant="small" tone="textMuted">
                  One reading so far. The chart appears with the second.
                </Text>
              )}
              {statLines(kind, trend.stats).map((line) => (
                <Text key={line} variant="small">
                  {line}
                </Text>
              ))}
              {trend.paused_note ? (
                <Text variant="caption" tone="textMuted">
                  {trend.paused_note}
                </Text>
              ) : null}
            </>
          )
        }
      </Async>
    </Card>
  );
}

function History({ kind }: { kind: "bp" | "sugar" }) {
  const api = useApi();
  const refresh = useRefreshTracker();
  const query = useTrackerReadings(kind);
  const remove = useMutation({
    mutationFn: (id: number) => trackerApi.removeReading(api, id),
    onSuccess: () => refresh(),
  });

  function confirm(id: number) {
    NativeAlert.alert("Remove this reading?", "It is removed from your history, charts and averages.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate(id) },
    ]);
  }

  return (
    <Card accessibilityLabel="Your readings">
      <Text variant="title">Your readings</Text>
      <Async query={query}>
        {(page) =>
          page.items.length === 0 ? (
            <Text tone="textMuted">Nothing logged yet.</Text>
          ) : (
            page.items.map((reading) => (
              <View key={reading.id ?? reading.measured_at} style={styles.row}>
                <View style={styles.grow}>
                  <Text variant="bodyMedium">{describeReading(reading)}</Text>
                  <Text variant="caption" tone="textMuted">
                    {`${formatDay(reading.measured_at)}, ${formatTime(reading.measured_at)}${reading.context_label ? ` · ${reading.context_label}` : ""}`}
                  </Text>
                </View>
                {reading.category ? <Badge label={reading.category.label} tone={toneOf(reading.category)} /> : null}
                {reading.id !== null ? (
                  <Button
                    title="Remove"
                    variant="ghost"
                    fullWidth={false}
                    accessibilityLabel={`Remove the reading from ${formatDay(reading.measured_at)}`}
                    onPress={() => confirm(reading.id as number)}
                  />
                ) : null}
              </View>
            ))
          )
        }
      </Async>
      {remove.isError ? <Alert tone="error">{errorText(remove.error)}</Alert> : null}
    </Card>
  );
}

const REMINDERS: { key: "remind_bp" | "remind_sugar" | "remind_weight"; label: string }[] = [
  { key: "remind_bp", label: "Blood pressure" },
  { key: "remind_sugar", label: "Blood sugar" },
  { key: "remind_weight", label: "Weight" },
];

function PrivacyCard({ settings }: { settings: TrackerSettings }) {
  const api = useApi();
  const refresh = useRefreshTracker();
  const save = useMutation({
    mutationFn: (next: Partial<TrackerSettings>) => trackerApi.saveSettings(api, { ...settings, ...next }),
    onSuccess: () => refresh(),
  });
  const erase = useMutation({ mutationFn: () => trackerApi.deleteAll(api), onSuccess: () => refresh() });

  function confirmErase() {
    NativeAlert.alert(
      "Delete all blood pressure and sugar data?",
      "This erases every reading, including older ones typed as text, and your tracker settings. Your weight and height stay. It cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete everything", style: "destructive", onPress: () => erase.mutate() },
      ],
    );
  }

  return (
    <Card>
      <Text variant="title">Who can see this, and reminders</Text>
      <Text variant="small" tone="textMuted">
        Your readings are never sent to an AI service or any outside service, and administrators cannot open them.
      </Text>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text variant="bodyMedium">Let doctors I give access to see my blood pressure and sugar summary</Text>
          <Text variant="caption" tone="textMuted">
            Latest readings, 30-day averages and warnings, never your notes. Every view is recorded. Turn it off and
            they see nothing.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Let doctors see my blood pressure and sugar summary"
          value={settings.share_with_doctors}
          disabled={save.isPending}
          onValueChange={(value) => save.mutate({ share_with_doctors: value })}
        />
      </View>
      <Text variant="bodyMedium">Daily reminder at 9:00 am</Text>
      <Text variant="caption" tone="textMuted">
        One notification a day if a chosen tracker has no reading yet. It only says &quot;You have a health tracking
        update.&quot;
      </Text>
      {REMINDERS.map((item) => (
        <View key={item.key} style={styles.row}>
          <Text style={styles.grow}>{item.label}</Text>
          <Switch
            accessibilityLabel={`Remind me about ${item.label.toLowerCase()}`}
            value={settings[item.key]}
            disabled={save.isPending}
            onValueChange={(value) => save.mutate({ [item.key]: value })}
          />
        </View>
      ))}
      {save.isError ? <Alert tone="error">{errorText(save.error)}</Alert> : null}
      {erase.isError ? <Alert tone="error">{errorText(erase.error)}</Alert> : null}
      <Button
        title={erase.isPending ? "Deleting..." : "Delete all blood pressure and sugar data"}
        variant="danger"
        loading={erase.isPending}
        onPress={confirmErase}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md, flexWrap: "wrap" },
  pair: { flexDirection: "row", gap: Spacing.md },
  grow: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
