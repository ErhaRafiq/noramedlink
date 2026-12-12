import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Button, Card, Chip, Input, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { formatDay } from "@/features/health/format";
import { cycleApi } from "../api";
import { EMPTY_LOG, FLOWS, MOODS, SYMPTOMS, logPayload, toggle, validateLog, type LogForm } from "../logic";
import { useCycleLog, useRefreshCycle } from "../queries";
import type { CycleDayLog } from "../types";

/** The daily log of one day. The parent gives it `key={day}`, so each day starts from what was saved. */
export function DayLogSection({ day }: { day: string }) {
  const query = useCycleLog(day);
  return (
    <Card accessibilityLabel="Daily log">
      <Text variant="title">{`Daily log: ${formatDay(day)}`}</Text>
      <Text variant="small" tone="textMuted">
        Only you can see what you log here.
      </Text>
      <Async query={query}>{(log) => <LogFields day={day} saved={log} />}</Async>
    </Card>
  );
}

function formFrom(log: CycleDayLog | null): LogForm {
  if (!log) return EMPTY_LOG;
  return {
    flow: log.flow,
    symptoms: log.symptoms,
    moods: log.moods,
    temperature: log.temperature_c != null ? String(log.temperature_c) : "",
    note: log.note ?? "",
  };
}

function LogFields({ day, saved: log }: { day: string; saved: CycleDayLog | null }) {
  const api = useApi();
  const refresh = useRefreshCycle();
  const [form, setForm] = useState<LogForm>(() => formFrom(log));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = useMutation({
    mutationFn: () => cycleApi.saveLog(api, day, logPayload(form)),
    onSuccess: async () => {
      await refresh();
      setSaved(true);
    },
  });

  function change(next: Partial<LogForm>) {
    setForm((current) => ({ ...current, ...next }));
    setSaved(false);
    setError(null);
  }
  function submit() {
    const problem = validateLog(form);
    setError(problem);
    if (!problem) save.mutate();
  }

  return (
    <>
      <Group label="Flow">
        {FLOWS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={form.flow === o.value}
            onPress={() => change({ flow: form.flow === o.value ? null : o.value })}
          />
        ))}
      </Group>
      <Group label="Symptoms">
        {SYMPTOMS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={form.symptoms.includes(o.value)}
            onPress={() => change({ symptoms: toggle(form.symptoms, o.value) })}
          />
        ))}
      </Group>
      <Group label="Mood">
        {MOODS.map((o) => (
          <Chip
            key={o.value}
            label={o.label}
            selected={form.moods.includes(o.value)}
            onPress={() => change({ moods: toggle(form.moods, o.value) })}
          />
        ))}
      </Group>
      <Input
        label="Temperature (°C, optional)"
        value={form.temperature}
        onChangeText={(temperature) => change({ temperature })}
        keyboardType="decimal-pad"
      />
      <Input
        label="Note (optional)"
        value={form.note}
        onChangeText={(note) => change({ note })}
        multiline
        maxLength={500}
        helper={`${form.note.length}/500`}
      />
      {error ? <Alert tone="error">{error}</Alert> : null}
      {save.isError ? <Alert tone="error">{errorText(save.error)}</Alert> : null}
      {saved ? <Alert tone="success">Saved.</Alert> : null}
      <Button title={save.isPending ? "Saving..." : "Save log"} loading={save.isPending} onPress={submit} />
    </>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="label">{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
