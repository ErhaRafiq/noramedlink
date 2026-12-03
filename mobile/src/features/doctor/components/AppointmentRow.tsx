import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, Input, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { modeLabel, paymentStatus, statusLabel } from "@/features/care/logic";
import { whenText } from "@/features/care/time";
import { openWebUrl } from "@/lib/safe-url";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { doctorApi } from "../api";
import { isBooked, meetingLinkProblem } from "../logic";
import { doctorKeys } from "../queries";
import type { OverviewAppointment } from "../types";

/** One appointment as the doctor sees it: who, when, how, and what the doctor can do about it. */
export function AppointmentRow({ appointment: a }: { appointment: OverviewAppointment }) {
  const router = useRouter();
  const api = useApi();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState(a.meetingUrl ?? "");
  const [showProblem, setShowProblem] = useState(false);
  const status = statusLabel(a.status);
  const booked = isBooked(a);
  const problem = meetingLinkProblem(link);

  const done = () => client.invalidateQueries({ queryKey: doctorKeys.overview });
  const change = useMutation({
    mutationFn: (to: "COMPLETED" | "NO_SHOW" | "CANCELLED") => doctorApi.setStatus(api, a.id, to),
    onSuccess: done,
  });
  const save = useMutation({
    mutationFn: () => doctorApi.setMeetingLink(api, a.id, link.trim()),
    onSuccess: async () => {
      setEditing(false);
      await done();
    },
  });

  function confirmCancel() {
    NativeAlert.alert("Cancel this appointment?", `${a.patientName} will be told.`, [
      { text: "Keep it", style: "cancel" },
      { text: "Cancel appointment", style: "destructive", onPress: () => change.mutate("CANCELLED") },
    ]);
  }

  return (
    <Card accessibilityLabel={`${a.patientName}, ${whenText(a.date)}`}>
      <Text variant="bodyMedium">{a.patientName}</Text>
      <Text variant="small" tone="textMuted">{`${whenText(a.date)} (PKT) · ${a.durationMinutes} min`}</Text>
      <View style={styles.badges}>
        <Badge label={status.label} tone={status.tone} />
        <Badge label={modeLabel(a.mode)} tone="info" />
        <Badge label={paymentStatus(a.paymentStatus).label} tone={paymentStatus(a.paymentStatus).tone} />
      </View>

      {a.hasDashboardAccess ? (
        <Button
          title="Open record"
          variant="secondary"
          fullWidth={false}
          accessibilityLabel={`Open the record of ${a.patientName}`}
          onPress={() => router.push(`/patients/${a.userId}?name=${encodeURIComponent(a.patientName)}`)}
        />
      ) : booked ? (
        <Text variant="small" tone="textMuted">
          To see this patient&apos;s record, ask them for their one-time code and enter it in the Patients tab.
        </Text>
      ) : null}

      {a.mode === "online" && booked ? (
        <View style={styles.group}>
          {a.meetingUrl && !editing ? (
            <>
              <Text variant="small" tone="textMuted" numberOfLines={1}>{`Meeting link: ${a.meetingUrl}`}</Text>
              <View style={styles.badges}>
                <Button
                  title="Open link"
                  variant="secondary"
                  fullWidth={false}
                  onPress={() => void openWebUrl(a.meetingUrl)}
                />
                <Button title="Change link" variant="ghost" fullWidth={false} onPress={() => setEditing(true)} />
              </View>
            </>
          ) : editing ? (
            <>
              <Input
                label="Meeting link"
                value={link}
                onChangeText={setLink}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="https://meet.example.com/..."
                helper="The patient sees it from 15 minutes before the start. Leave empty to remove it."
                error={showProblem ? problem : null}
              />
              <View style={styles.badges}>
                <Button
                  title="Save link"
                  fullWidth={false}
                  loading={save.isPending}
                  onPress={() => {
                    setShowProblem(true);
                    if (!problem) save.mutate();
                  }}
                />
                <Button title="Cancel" variant="ghost" fullWidth={false} onPress={() => setEditing(false)} />
              </View>
              {save.isError ? (
                <Alert tone="error">{errorText(save.error, "The link could not be saved.")}</Alert>
              ) : null}
            </>
          ) : (
            <Button title="Add meeting link" variant="secondary" fullWidth={false} onPress={() => setEditing(true)} />
          )}
        </View>
      ) : null}

      {booked ? (
        <View style={styles.badges}>
          <Button
            title="Mark completed"
            fullWidth={false}
            loading={change.isPending}
            onPress={() => change.mutate("COMPLETED")}
          />
          <Button title="Mark no-show" variant="secondary" fullWidth={false} onPress={() => change.mutate("NO_SHOW")} />
          <Button title="Cancel" variant="danger" fullWidth={false} onPress={confirmCancel} />
        </View>
      ) : null}
      {change.isError ? (
        <Alert tone="error">{errorText(change.error, "The appointment could not be changed.")}</Alert>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  group: { gap: Spacing.sm },
});
