import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { formatDay } from "@/features/health/format";
import type { HealthKind } from "@/features/health/types";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { isApiError } from "@/lib/api/errors";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { doctorApi } from "../api";
import { accessText } from "../logic";
import { doctorKeys, useOverview, usePatientBody, usePatientRecord, usePrescriptions } from "../queries";

const KINDS: { kind: HealthKind; title: string }[] = [
  { kind: "allergy", title: "Allergies" },
  { kind: "chronic_condition", title: "Long-term conditions" },
  { kind: "diagnosis", title: "Diagnoses" },
  { kind: "family_history", title: "Family history" },
];

/**
 * One patient's record, open only while the patient's code is valid. Readings are shown as written: the app does not
 * judge them. When the access has ended the server refuses and the screen says to ask for a new code.
 */
export function PatientRecordScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const patientId = Number(id);
  const router = useRouter();
  const api = useApi();
  const client = useQueryClient();
  const record = usePatientRecord(patientId);
  const body = usePatientBody(patientId);
  const prescriptions = usePrescriptions(patientId);
  const overview = useOverview();
  const pull = usePullRefresh(async () => {
    await Promise.all([record.refetch(), body.refetch(), prescriptions.refetch(), overview.refetch()]);
  });

  const me = overview.data?.patients.find((p) => p.id === patientId);
  const medicines = (overview.data?.medications ?? []).filter((m) => m.userId === patientId);
  const reports = (overview.data?.medicalRecords ?? []).filter((r) => r.userId === patientId);
  const closed = [record.error, body.error, prescriptions.error].some(
    (e) => isApiError(e) && (e.status === 403 || e.status === 404),
  );

  const end = useMutation({
    mutationFn: () => doctorApi.endAccess(api, patientId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["doctor"] });
      router.replace("/patients");
    },
  });
  const cancel = useMutation({
    mutationFn: (prescriptionId: number) => doctorApi.cancelPrescription(api, patientId, prescriptionId),
    onSuccess: () => client.invalidateQueries({ queryKey: doctorKeys.prescriptions(patientId) }),
  });

  function confirmEnd() {
    NativeAlert.alert("End access?", "The record will close. You will need a new code to open it again.", [
      { text: "Keep open", style: "cancel" },
      { text: "End access", style: "destructive", onPress: () => end.mutate() },
    ]);
  }
  function confirmCancel(prescriptionId: number) {
    NativeAlert.alert("Cancel this prescription?", "The patient will see it as cancelled.", [
      { text: "Keep it", style: "cancel" },
      { text: "Cancel prescription", style: "destructive", onPress: () => cancel.mutate(prescriptionId) },
    ]);
  }

  if (closed) {
    return (
      <Screen sensitive edges={["left", "right"]}>
        <Alert tone="warning" title="Access has ended">
          {"This record is closed. Ask the patient for a new one-time code to open it again."}
        </Alert>
        <Button title="Back to patients" onPress={() => router.replace("/patients")} />
      </Screen>
    );
  }

  const entries = record.data ?? [];
  return (
    <Screen sensitive edges={["left", "right"]} refresh={pull}>
      <Text variant="heading" accessibilityRole="header">
        {name ?? "Patient"}
      </Text>
      {me ? <Text tone="textMuted">{accessText(me.accessExpiresAt)}</Text> : null}
      <View style={styles.row}>
        <Button
          title="Write a prescription"
          fullWidth={false}
          onPress={() => router.push(`/patients/${patientId}/prescribe?name=${encodeURIComponent(name ?? "")}`)}
        />
        <Button title="End access" variant="ghost" fullWidth={false} onPress={confirmEnd} loading={end.isPending} />
      </View>
      <View style={styles.row}>
        <Button
          title="Diagnoses"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push(`/patients/${patientId}/diagnoses`)}
        />
        <Button
          title="Suggest tests"
          variant="secondary"
          fullWidth={false}
          onPress={() => router.push(`/patients/${patientId}/tests`)}
        />
      </View>
      {end.isError ? <Alert tone="error">{errorText(end.error, "Access could not be ended. Try again.")}</Alert> : null}

      <Card accessibilityLabel="Health record">
        <Text variant="title">Health record</Text>
        {record.isPending ? (
          <Skeleton height={80} />
        ) : record.isError ? (
          <Alert tone="error">{errorText(record.error, "The health record could not be loaded.")}</Alert>
        ) : (
          KINDS.map(({ kind, title }) => {
            const items = entries.filter((e) => e.kind === kind && e.status === "active");
            return (
              <View key={kind} style={styles.group}>
                <Text variant="label">{title}</Text>
                {items.length === 0 ? (
                  <Text variant="small" tone="textMuted">
                    None recorded.
                  </Text>
                ) : (
                  items.map((e) => (
                    <View key={e.id} style={styles.group}>
                      <Text>{`${e.name}${e.severity ? ` (${e.severity})` : ""}`}</Text>
                      {e.note ? (
                        <Text variant="small" tone="textMuted">
                          {e.note}
                        </Text>
                      ) : null}
                      <Text variant="small" tone="textMuted">
                        {`Added by ${e.added_by_role === "doctor" ? (e.added_by_name ?? "a doctor") : "the patient"}${e.since ? ` · since ${formatDay(e.since)}` : ""}`}
                      </Text>
                      {!e.recognised ? <Badge label="Not known to the medicine check" tone="warning" /> : null}
                    </View>
                  ))
                )}
              </View>
            );
          })
        )}
      </Card>

      <Card accessibilityLabel="Body measurements">
        <Text variant="title">Weight and height</Text>
        {body.isPending ? (
          <Skeleton height={60} />
        ) : body.data ? (
          <View style={styles.group}>
            <Text>
              {body.data.weight
                ? `Weight ${body.data.weight.value} kg (${formatDay(body.data.weight.measured_on)}, entered by ${body.data.weight.added_by_role})`
                : "Weight not recorded."}
            </Text>
            {body.data.weight && body.data.weight_current === false ? (
              <Text variant="small" tone="warning">
                {`Older than ${body.data.weight_max_age_days} days: the dose check does not use it.`}
              </Text>
            ) : null}
            <Text>{body.data.height ? `Height ${body.data.height.value} cm` : "Height not recorded."}</Text>
            {body.data.bmi !== null ? (
              <Text>{`BMI ${body.data.bmi}${body.data.bmi_category ? ` (${body.data.bmi_category})` : ""}`}</Text>
            ) : null}
            <Text variant="small" tone="textMuted">
              {body.data.disclaimer}
            </Text>
          </View>
        ) : (
          <Alert tone="error">{errorText(body.error, "Body measurements could not be loaded.")}</Alert>
        )}
      </Card>

      <Card accessibilityLabel="Latest reading">
        <Text variant="title">Latest blood pressure and sugar</Text>
        {me?.latestVitals ? (
          <Text>{`${me.latestVitals.bloodPressure} · sugar ${me.latestVitals.sugarLevel} (${formatDay(me.latestVitals.createdAt)})`}</Text>
        ) : (
          <Text tone="textMuted">No readings yet.</Text>
        )}
      </Card>

      <Card accessibilityLabel="Medicines">
        <Text variant="title">Medicines the patient takes</Text>
        {medicines.length === 0 ? (
          <Text tone="textMuted">None recorded.</Text>
        ) : (
          medicines.map((m) => (
            <Text
              key={m.id}
            >{`${m.name}, ${m.dosage}${m.status === "ACTIVE" ? "" : ` (${m.status.toLowerCase()})`}`}</Text>
          ))
        )}
      </Card>

      <Card accessibilityLabel="Reports">
        <Text variant="title">Reports</Text>
        {reports.length === 0 ? (
          <Text tone="textMuted">No reports.</Text>
        ) : (
          reports.map((r) => (
            <Text
              key={r.id}
            >{`${r.title} · ${formatDay(r.createdAt)}${r.validationStatus ? ` · ${r.validationStatus.toLowerCase().replaceAll("_", " ")}` : ""}`}</Text>
          ))
        )}
      </Card>

      <Card accessibilityLabel="Prescriptions">
        <Text variant="title">Prescriptions</Text>
        {prescriptions.isPending ? (
          <Skeleton height={60} />
        ) : prescriptions.isError ? (
          <Alert tone="error">{errorText(prescriptions.error, "Prescriptions could not be loaded.")}</Alert>
        ) : (prescriptions.data?.items ?? []).length === 0 ? (
          <Text tone="textMuted">None yet.</Text>
        ) : (
          prescriptions.data!.items.map((p) => (
            <View key={p.id} style={styles.group}>
              <Text variant="bodyMedium">{`${formatDay(p.created_at)} · ${p.doctor_name}`}</Text>
              {p.items.map((item, i) => (
                <Text key={i}>
                  {[item.medicine, item.dose, item.frequency, item.duration].filter(Boolean).join(", ")}
                </Text>
              ))}
              {p.status === "cancelled" ? (
                <Badge label="Cancelled" tone="danger" />
              ) : (
                <Button
                  title="Cancel prescription"
                  variant="ghost"
                  fullWidth={false}
                  onPress={() => confirmCancel(p.id)}
                  loading={cancel.isPending && cancel.variables === p.id}
                />
              )}
            </View>
          ))
        )}
        {cancel.isError ? (
          <Alert tone="error">{errorText(cancel.error, "The prescription could not be cancelled.")}</Alert>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.xs },
  row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
