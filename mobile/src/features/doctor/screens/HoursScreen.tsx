import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Chip, Screen, Skeleton, Text, TimeField } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { doctorApi } from "../api";
import { DAYS, hhmm, sortWindows, windowProblem, type Draft } from "../hours-logic";
import { doctorKeys, useAvailability } from "../queries";
import type { Availability, AvailabilityWindow } from "../types";

/** Loads the hours, then hands them to the editor, which starts from them and keeps its own edits. */
export function HoursScreen() {
  const current = useAvailability();
  if (current.isPending) {
    return (
      <Screen edges={["left", "right"]}>
        <Skeleton height={160} />
      </Screen>
    );
  }
  if (current.isError) {
    return (
      <Screen edges={["left", "right"]}>
        <Alert tone="error">{errorText(current.error, "Your hours could not be loaded.")}</Alert>
        <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => current.refetch()} />
      </Screen>
    );
  }
  return <HoursEditor data={current.data} />;
}

/** The weekly times patients can book, in clinic time. Appointments already booked stay as they are. */
function HoursEditor({ data }: { data: Availability }) {
  const api = useApi();
  const client = useQueryClient();
  const [windows, setWindows] = useState<AvailabilityWindow[]>(() =>
    data.windows.map((w) => ({ ...w, start_time: hhmm(w.start_time), end_time: hhmm(w.end_time) })),
  );
  const [draft, setDraft] = useState<Draft>({ weekday: 0, start: "09:00", end: "13:00", slot: 30 });
  const [problem, setProblem] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const save = useMutation({
    mutationFn: () => doctorApi.saveAvailability(api, windows),
    onSuccess: async () => {
      setDirty(false);
      await client.invalidateQueries({ queryKey: doctorKeys.availability });
    },
  });

  function add() {
    const found = windowProblem(draft, windows);
    setProblem(found);
    if (found) return;
    setWindows((list) => [
      ...list,
      { weekday: draft.weekday, start_time: draft.start, end_time: draft.end, slot_minutes: draft.slot },
    ]);
    setDirty(true);
  }

  const choices = data.slot_choices;
  return (
    <Screen edges={["left", "right"]}>
      <Text tone="textMuted">{`Times are in clinic time (${data.timezone}).`}</Text>
      {windows.length === 0 ? (
        <Alert tone="warning">You have no weekly hours yet, so patients cannot book you.</Alert>
      ) : (
        sortWindows(windows).map((w) => (
          <Card key={`${w.weekday}-${w.start_time}`}>
            <Text variant="bodyMedium">{DAYS[w.weekday]}</Text>
            <Text>{`${w.start_time} to ${w.end_time}, ${w.slot_minutes}-minute appointments`}</Text>
            <Button
              title="Remove"
              variant="ghost"
              fullWidth={false}
              accessibilityLabel={`Remove ${DAYS[w.weekday]} ${w.start_time} to ${w.end_time}`}
              onPress={() => {
                setWindows((list) => list.filter((x) => x !== w));
                setDirty(true);
              }}
            />
          </Card>
        ))
      )}

      <Card>
        <Text variant="title">Add a window</Text>
        <View style={styles.chips}>
          {DAYS.map((day, index) => (
            <Chip
              key={day}
              label={day.slice(0, 3)}
              selected={draft.weekday === index}
              onPress={() => setDraft({ ...draft, weekday: index })}
            />
          ))}
        </View>
        <TimeField label="From" value={draft.start} onChange={(v) => setDraft({ ...draft, start: v })} />
        <TimeField label="Until" value={draft.end} onChange={(v) => setDraft({ ...draft, end: v })} />
        <Text variant="label">Minutes per appointment</Text>
        <View style={styles.chips}>
          {choices.map((m) => (
            <Chip
              key={m}
              label={String(m)}
              selected={draft.slot === m}
              onPress={() => setDraft({ ...draft, slot: m })}
            />
          ))}
        </View>
        {problem ? (
          <Text tone="danger" variant="small">
            {problem}
          </Text>
        ) : null}
        <Button title="Add window" variant="secondary" fullWidth={false} onPress={add} />
      </Card>

      {save.isError ? <Alert tone="error">{errorText(save.error, "Your hours could not be saved.")}</Alert> : null}
      {save.isSuccess && !dirty ? <Alert tone="success">Your hours are saved.</Alert> : null}
      <Button title="Save hours" onPress={() => save.mutate()} loading={save.isPending} disabled={!dirty} />
    </Screen>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm } });
