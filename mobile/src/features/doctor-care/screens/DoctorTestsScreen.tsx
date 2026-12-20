import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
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
import type { Urgency } from "../api";
import { useCatalogue, useDoctorTests, useTestActions } from "../queries";

/** Tests a doctor suggests to a patient. The patient decides whether to do them; nothing here is a result. */
export function DoctorTestsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const patientId = Number(id);
  const list = useDoctorTests(patientId);
  const catalogue = useCatalogue();
  const actions = useTestActions(patientId);
  const pull = usePullRefresh(() => list.refetch());
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [urgency, setUrgency] = useState<Urgency | "">("routine");
  const [problem, setProblem] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const prep = catalogue.data?.items.find((t) => t.name === name)?.prep ?? null;

  function suggest() {
    if (name.trim().length < 2 || reason.trim().length < 3 || !urgency) {
      setProblem("Add the test name and why it is needed.");
      return;
    }
    setProblem(null);
    actions.suggest.mutate(
      { name: name.trim(), reason: reason.trim(), urgency, prep },
      {
        onSuccess: () => {
          setOpen(false);
          setName("");
          setReason("");
        },
      },
    );
  }

  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      {open ? (
        <Card accessibilityLabel="Suggest a test">
          <Text variant="title">Suggest a test</Text>
          <Input label="Test name" value={name} onChangeText={setName} />
          <View style={styles.row}>
            {(catalogue.data?.items ?? []).slice(0, 12).map((t) => (
              <Chip key={t.name} label={t.name} selected={name === t.name} onPress={() => setName(t.name)} />
            ))}
          </View>
          <Input label="Why it is needed" value={reason} onChangeText={setReason} multiline />
          <SegmentedControl<Urgency>
            label="Urgency"
            value={urgency}
            onChange={setUrgency}
            options={[
              { value: "routine", label: "Routine" },
              { value: "soon", label: "Soon" },
              { value: "urgent", label: "Urgent" },
            ]}
          />
          {problem || actions.suggest.isError ? (
            <Alert tone="error">
              {problem ?? errorText(actions.suggest.error, "The test could not be suggested.")}
            </Alert>
          ) : null}
          <View style={styles.row}>
            <Button
              title="Suggest to patient"
              fullWidth={false}
              loading={actions.suggest.isPending}
              onPress={suggest}
            />
            <Button title="Cancel" variant="ghost" fullWidth={false} onPress={() => setOpen(false)} />
          </View>
        </Card>
      ) : (
        <Button title="Suggest tests" fullWidth={false} onPress={() => setOpen(true)} />
      )}
      {list.isPending ? (
        <Skeleton height={100} />
      ) : list.isError ? (
        <Alert tone="error">{errorText(list.error, "Tests could not be loaded.")}</Alert>
      ) : items.length === 0 ? (
        <EmptyState
          icon="flask-outline"
          title="No tests suggested yet"
          description="Suggest one and the patient sees it in My tests."
        />
      ) : (
        items.map((t) => (
          <Card key={t.id} accessibilityLabel={`Test: ${t.name}`}>
            <View style={styles.row}>
              <Badge label={t.urgency} tone={t.urgency === "urgent" ? "danger" : "neutral"} />
              <Badge
                label={t.status === "suggested" ? "Waiting" : t.status === "done" ? "Done" : "Cancelled"}
                tone={t.status === "done" ? "success" : "neutral"}
              />
            </View>
            <Text variant="title">{t.name}</Text>
            <Text>{t.reason}</Text>
            {t.mine && t.status === "suggested" ? (
              <Button
                title="Cancel this test"
                variant="secondary"
                fullWidth={false}
                loading={actions.cancel.isPending}
                onPress={() => actions.cancel.mutate(t.id)}
              />
            ) : null}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: Spacing.sm, flexWrap: "wrap" } });
