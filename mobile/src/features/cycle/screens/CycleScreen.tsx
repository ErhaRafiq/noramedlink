import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, Switch, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Badge, Button, Card, DateField, Input, Screen, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { formatDay } from "@/features/health/format";
import { cycleApi } from "../api";
import { CONFIDENCE_LABEL, PHASE_LABEL, validateLengths } from "../logic";
import { useCycleOverview, useCyclePeriods, useRefreshCycle } from "../queries";
import type { CycleOverview, CyclePeriod, CycleSettings } from "../types";
import { CycleMonth } from "./CycleMonth";
import { DayLogSection } from "./DayLogSection";

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Cycle tracking for female patients: today, calendar, daily log, averages, history and privacy. */
export function CycleScreen() {
  const overview = useCycleOverview();
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Async query={overview}>
        {(data) =>
          !data.available ? (
            <Alert tone="info">Cycle tracking is only available for female patients.</Alert>
          ) : !data.set_up || !data.settings ? (
            <SetupCard initial={null} />
          ) : (
            <Tracker data={data} settings={data.settings} />
          )
        }
      </Async>
    </Screen>
  );
}

function Tracker({ data, settings }: { data: CycleOverview; settings: CycleSettings }) {
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState(false);
  return (
    <>
      <TodayCard data={data} />
      {editing ? <SetupCard initial={settings} onDone={() => setEditing(false)} /> : null}
      <CycleMonth selected={day} onSelect={setDay} />
      <DayLogSection key={day} day={day} />
      <InsightsCard data={data} />
      <HistoryCard />
      <PrivacyCard settings={settings} />
      {!editing ? (
        <Button title="Change my usual lengths" variant="secondary" onPress={() => setEditing(true)} />
      ) : null}
    </>
  );
}

function SetupCard({ initial, onDone }: { initial: CycleSettings | null; onDone?: () => void }) {
  const api = useApi();
  const refresh = useRefreshCycle();
  const [cycle, setCycle] = useState(String(initial?.usual_cycle_length ?? 28));
  const [period, setPeriod] = useState(String(initial?.usual_period_length ?? 5));
  const [last, setLast] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      cycleApi.saveSettings(api, {
        usual_cycle_length: Number(cycle),
        usual_period_length: Number(period),
        ...(last && !initial ? { last_period_start: last } : {}),
      }),
    onSuccess: async () => {
      await refresh();
      onDone?.();
    },
  });
  function submit() {
    const problem = validateLengths(cycle, period);
    setError(problem);
    if (!problem) save.mutate();
  }
  return (
    <Card>
      <Text variant="title">{initial ? "Your usual cycle" : "Set up cycle tracking"}</Text>
      <Text variant="small" tone="textMuted">
        Optional and private. Only you can see it. Nothing is shared with a doctor unless you switch that on.
      </Text>
      <Input
        label="Usual cycle length (days)"
        value={cycle}
        onChangeText={setCycle}
        keyboardType="number-pad"
        helper="15 to 90"
      />
      <Input
        label="Usual period length (days)"
        value={period}
        onChangeText={setPeriod}
        keyboardType="number-pad"
        helper="1 to 15"
      />
      {!initial ? <DateField label="First day of your last period (optional)" value={last} onChange={setLast} /> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {save.isError ? <Alert tone="error">{errorText(save.error)}</Alert> : null}
      <Button
        title={save.isPending ? "Saving..." : initial ? "Save" : "Start tracking"}
        loading={save.isPending}
        onPress={submit}
      />
    </Card>
  );
}

function TodayCard({ data }: { data: CycleOverview }) {
  const api = useApi();
  const refresh = useRefreshCycle();
  const start = useMutation({ mutationFn: () => cycleApi.startToday(api), onSuccess: () => refresh() });
  const end = useMutation({ mutationFn: () => cycleApi.endToday(api), onSuccess: () => refresh() });
  const { today: card, prediction } = data;
  const failure = start.error ?? end.error;
  return (
    <Card accessibilityLabel="Today">
      <Text variant="caption" tone="textMuted">
        Today
      </Text>
      <Text variant="heading" accessibilityRole="header">
        {data.paused ? "Predictions paused" : (card?.headline ?? "Log your last period")}
      </Text>
      {!data.paused && card?.cycle_day ? (
        <Text
          variant="small"
          tone="textMuted"
        >{`Cycle day ${card.cycle_day}${card.phase ? ` · ${PHASE_LABEL[card.phase] ?? card.phase}` : ""}`}</Text>
      ) : null}
      {data.paused ? <Alert tone="info">{data.note ?? ""}</Alert> : null}
      {prediction && !data.paused ? (
        <View style={styles.facts}>
          <Text variant="small">{`Next period: ${formatDay(prediction.next_period)} (likely ${formatDay(prediction.range_start)} to ${formatDay(prediction.range_end)})`}</Text>
          <Text variant="small">{`Fertile window (estimate): ${formatDay(prediction.fertile_start)} to ${formatDay(prediction.fertile_end)}`}</Text>
          <Text variant="small">{`Estimated ovulation: ${formatDay(prediction.ovulation)}`}</Text>
          <Badge
            label={CONFIDENCE_LABEL[prediction.confidence]}
            tone={
              prediction.confidence === "high" ? "success" : prediction.confidence === "medium" ? "info" : "warning"
            }
          />
        </View>
      ) : null}
      <Button
        title={start.isPending ? "Saving..." : "My period started today"}
        loading={start.isPending}
        disabled={Boolean(data.current_period) || end.isPending}
        onPress={() => start.mutate()}
      />
      <Button
        title={end.isPending ? "Saving..." : "My period ended today"}
        variant="secondary"
        loading={end.isPending}
        disabled={!data.current_period?.ongoing || start.isPending}
        onPress={() => end.mutate()}
      />
      {failure ? <Alert tone="error">{errorText(failure)}</Alert> : null}
      <Text variant="caption" tone="textMuted">
        {`${data.note ?? ""} Predictions are estimates and cannot be used to prevent or plan a pregnancy.`}
      </Text>
    </Card>
  );
}

function InsightsCard({ data }: { data: CycleOverview }) {
  const a = data.averages;
  const none = "Not enough data";
  return (
    <Card>
      <Text variant="title">Averages</Text>
      {a && a.cycles_counted + (a.period_length ? 1 : 0) > 0 ? (
        <>
          <Text variant="small">{`Average cycle: ${a.cycle_length != null ? `${a.cycle_length} days` : none}`}</Text>
          <Text variant="small">{`Average period: ${a.period_length != null ? `${a.period_length} days` : none}`}</Text>
          <Text variant="small">{`Shortest cycle: ${a.shortest_cycle != null ? `${a.shortest_cycle} days` : none}`}</Text>
          <Text variant="small">{`Longest cycle: ${a.longest_cycle != null ? `${a.longest_cycle} days` : none}`}</Text>
          <Text variant="small">{`Regularity: ${a.regularity ? (a.regularity === "regular" ? "Regular" : "Irregular") : "Needs 3 or more cycles"}`}</Text>
        </>
      ) : (
        <Text variant="small" tone="textMuted">
          Averages appear after you log a few periods.
        </Text>
      )}
      {!data.paused
        ? data.warnings.map((warning) => (
            <Alert key={warning.code} tone="warning">{`Worth mentioning to a doctor. ${warning.text}`}</Alert>
          ))
        : null}
    </Card>
  );
}

function HistoryCard() {
  const api = useApi();
  const refresh = useRefreshCycle();
  const periods = useCyclePeriods();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const add = useMutation({
    mutationFn: () => cycleApi.addPeriod(api, { start_date: start, end_date: end || null }),
    onSuccess: async () => {
      setStart("");
      setEnd("");
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: number) => cycleApi.removePeriod(api, id),
    onSuccess: () => refresh(),
  });
  function confirmRemove(period: CyclePeriod) {
    NativeAlert.alert("Delete this period?", "It is removed from your history and predictions.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => remove.mutate(period.id) },
    ]);
  }
  return (
    <Card>
      <Text variant="title">Your periods</Text>
      <Async query={periods}>
        {(page) =>
          page.items.length === 0 ? (
            <Text variant="small" tone="textMuted">
              No periods logged yet.
            </Text>
          ) : (
            <>
              {page.items.map((period) => (
                <View key={period.id} style={styles.row}>
                  <Text variant="small" style={styles.grow}>
                    {`${formatDay(period.start_date)}${period.end_date ? ` to ${formatDay(period.end_date)}` : " (ongoing)"}`}
                  </Text>
                  <Button
                    title="Delete"
                    variant="ghost"
                    fullWidth={false}
                    accessibilityLabel={`Delete period from ${formatDay(period.start_date)}`}
                    onPress={() => confirmRemove(period)}
                  />
                </View>
              ))}
            </>
          )
        }
      </Async>
      <Text variant="label">Add a past period</Text>
      <DateField label="First day" value={start} onChange={setStart} />
      <DateField label="Last day (optional)" value={end} onChange={setEnd} />
      {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
      {remove.isError ? <Alert tone="error">{errorText(remove.error)}</Alert> : null}
      <Button
        title={add.isPending ? "Saving..." : "Add period"}
        variant="secondary"
        loading={add.isPending}
        disabled={!start}
        onPress={() => add.mutate()}
      />
    </Card>
  );
}

function PrivacyCard({ settings }: { settings: CycleSettings }) {
  const api = useApi();
  const refresh = useRefreshCycle();
  const share = useMutation({
    mutationFn: (value: boolean) =>
      cycleApi.saveSettings(api, {
        usual_cycle_length: settings.usual_cycle_length,
        usual_period_length: settings.usual_period_length,
        share_with_doctors: value,
      }),
    onSuccess: () => refresh(),
  });
  const erase = useMutation({ mutationFn: () => cycleApi.deleteAll(api), onSuccess: () => refresh() });
  function confirmErase() {
    NativeAlert.alert(
      "Delete all cycle data?",
      "This erases your settings, every period and every daily log. It cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete everything", style: "destructive", onPress: () => erase.mutate() },
      ],
    );
  }
  return (
    <Card>
      <Text variant="title">Who can see this</Text>
      <Text variant="small" tone="textMuted">
        Only you. Your cycle data is never sent to an AI service or any outside service, and administrators cannot see
        it.
      </Text>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text variant="bodyMedium">Share a summary with doctors I give access to</Text>
          <Text variant="caption" tone="textMuted">
            Only your last period, averages, regularity and warnings. Never daily logs, symptoms, mood or notes. Off by
            default.
          </Text>
        </View>
        <Switch
          accessibilityLabel="Share a cycle summary with doctors I give access to"
          value={settings.share_with_doctors}
          disabled={share.isPending}
          onValueChange={(value) => share.mutate(value)}
        />
      </View>
      {share.isError ? <Alert tone="error">{errorText(share.error)}</Alert> : null}
      {erase.isError ? <Alert tone="error">{errorText(erase.error)}</Alert> : null}
      <Button
        title={erase.isPending ? "Deleting..." : "Delete all cycle data"}
        variant="danger"
        loading={erase.isPending}
        onPress={confirmErase}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  facts: { gap: Spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  grow: { flex: 1 },
});
