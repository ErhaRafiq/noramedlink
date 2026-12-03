import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert as NativeAlert, Linking, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, Chip, Input, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { clinicDateTime } from "@/features/care/time";
import { dialLink } from "@/lib/safe-url";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { visitApi } from "../visit-api";
import { isOpenVisit } from "../visit-queries";
import type { CancelReason, DoctorVisit } from "../visit-types";

const REASONS: { value: CancelReason; label: string }[] = [
  { value: "unwell", label: "I am unwell" },
  { value: "urgent_elsewhere", label: "Urgent case elsewhere" },
  { value: "too_far", label: "Too far" },
  { value: "patient_unreachable", label: "Patient unreachable" },
  { value: "other", label: "Other" },
];

export const closeProblem = (v: { findings: string; advice: string; follow_up: string }) =>
  v.findings.trim().length < 3 || v.advice.trim().length < 3 || v.follow_up.trim().length < 2
    ? "Write the findings, the advice and the follow-up."
    : null;

/** A visit this doctor accepted: the patient's contact details, the next step, and the closing note. */
export function DoctorVisitCard({ visit }: { visit: DoctorVisit }) {
  const api = useApi();
  const client = useQueryClient();
  const [eta, setEta] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [note, setNote] = useState({ findings: "", advice: "", follow_up: "" });
  const [showProblem, setShowProblem] = useState(false);
  const open = isOpenVisit(visit.status);
  const p = visit.patient;

  const refresh = () => client.invalidateQueries({ queryKey: ["doctor"] });
  const step = useMutation({
    mutationFn: async (which: "en-route" | "arrived" | "complete" | "close" | "escalate") => {
      if (which === "en-route") return visitApi.enRoute(api, visit.id, Number(eta) > 0 ? Number(eta) : undefined);
      if (which === "arrived") return visitApi.arrived(api, visit.id);
      if (which === "complete") return visitApi.complete(api, visit.id);
      if (which === "escalate") return visitApi.escalate(api, visit.id);
      return visitApi.close(api, visit.id, {
        findings: note.findings.trim(),
        advice: note.advice.trim(),
        follow_up: note.follow_up.trim(),
      });
    },
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: (reason: CancelReason) => visitApi.cancel(api, visit.id, reason),
    onSettled: async () => {
      setChoosing(false);
      await refresh();
    },
  });

  function confirmEscalate() {
    NativeAlert.alert("Refer to emergency care?", "The patient is told to call 1122 and the visit ends.", [
      { text: "Not now", style: "cancel" },
      { text: "Refer to emergency care", style: "destructive", onPress: () => step.mutate("escalate") },
    ]);
  }

  const error = step.error ?? cancel.error;
  return (
    <Card accessibilityLabel={`Home visit, ${p.name}, ${visit.status_label}`}>
      <Text variant="bodyMedium">{p.name}</Text>
      <View style={styles.row}>
        <Badge label={visit.status_label} tone={open ? "success" : "neutral"} />
        <Text variant="small" tone="textMuted">{`${clinicDateTime(visit.created_at)} (PKT)`}</Text>
      </View>
      <Text>{visit.reason}</Text>
      <Text variant="small" tone="textMuted">{`${visit.specialty} · ${visit.distance}`}</Text>

      {open && p.phone ? (
        <View style={styles.group}>
          <Text variant="label">Contact</Text>
          <Text>{p.phone}</Text>
          {p.address_text ? <Text>{p.address_text}</Text> : null}
          {p.location ? <Text variant="small" tone="textMuted">{`Location: ${p.location}`}</Text> : null}
          <View style={styles.row}>
            <Button
              title="Call"
              variant="secondary"
              fullWidth={false}
              onPress={() => {
                const link = dialLink(p.phone!);
                if (link) void Linking.openURL(link);
              }}
            />
            {p.latitude !== null && p.longitude !== null ? (
              <Button
                title="Open in maps"
                variant="secondary"
                fullWidth={false}
                onPress={() =>
                  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`)
                }
              />
            ) : null}
          </View>
        </View>
      ) : null}

      {visit.eta ? <Text variant="small">{`Your estimate: about ${visit.eta.minutes} minutes.`}</Text> : null}

      {visit.status === "accepted" ? (
        <View style={styles.group}>
          <Input
            label="Minutes until you arrive (optional)"
            value={eta}
            onChangeText={(v) => setEta(v.replace(/\D/g, "").slice(0, 3))}
            keyboardType="number-pad"
            helper="Shown to the patient as your own estimate."
          />
          <Button title="I am on the way" loading={step.isPending} onPress={() => step.mutate("en-route")} />
        </View>
      ) : null}
      {visit.status === "en_route" ? (
        <Button title="I have arrived" loading={step.isPending} onPress={() => step.mutate("arrived")} />
      ) : null}
      {visit.status === "arrived" ? (
        <Button title="Visit finished" loading={step.isPending} onPress={() => step.mutate("complete")} />
      ) : null}
      {visit.status === "completed" ? (
        <View style={styles.group}>
          <Text variant="title">Closing note</Text>
          <Text variant="small" tone="textMuted">
            The patient sees this and it is saved to their record.
          </Text>
          <Input
            label="Findings"
            value={note.findings}
            onChangeText={(v) => setNote({ ...note, findings: v })}
            multiline
            maxLength={2000}
          />
          <Input
            label="Advice"
            value={note.advice}
            onChangeText={(v) => setNote({ ...note, advice: v })}
            multiline
            maxLength={2000}
          />
          <Input
            label="Follow-up"
            value={note.follow_up}
            onChangeText={(v) => setNote({ ...note, follow_up: v })}
            multiline
            maxLength={1000}
          />
          {showProblem && closeProblem(note) ? (
            <Text tone="danger" variant="small">
              {closeProblem(note)}
            </Text>
          ) : null}
          <Button
            title="Close the visit"
            loading={step.isPending}
            onPress={() => {
              setShowProblem(true);
              if (!closeProblem(note)) step.mutate("close");
            }}
          />
        </View>
      ) : null}

      {visit.summary ? (
        <View style={styles.group}>
          <Text variant="label">Closing note</Text>
          <Text>{`Findings: ${visit.summary.findings}`}</Text>
          <Text>{`Advice: ${visit.summary.advice}`}</Text>
          <Text>{`Follow-up: ${visit.summary.follow_up}`}</Text>
        </View>
      ) : null}

      {["accepted", "en_route", "arrived"].includes(visit.status) ? (
        <View style={styles.group}>
          {choosing ? (
            <>
              <Text variant="label">Why can you not do this visit?</Text>
              <Text variant="small" tone="textMuted">
                Before you arrive, the request goes to the next doctor. After you arrive, the visit ends.
              </Text>
              <View style={styles.row}>
                {REASONS.map((r) => (
                  <Chip key={r.value} label={r.label} onPress={() => cancel.mutate(r.value)} />
                ))}
              </View>
              <Button title="Keep the visit" variant="ghost" fullWidth={false} onPress={() => setChoosing(false)} />
            </>
          ) : (
            <View style={styles.row}>
              <Button
                title="I cannot do this visit"
                variant="ghost"
                fullWidth={false}
                onPress={() => setChoosing(true)}
              />
              <Button title="Emergency referral" variant="danger" fullWidth={false} onPress={confirmEscalate} />
            </View>
          )}
        </View>
      ) : null}
      {error ? <Alert tone="error">{errorText(error, "That did not work. Try again.")}</Alert> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm, alignItems: "center" },
  group: { gap: Spacing.sm },
});
