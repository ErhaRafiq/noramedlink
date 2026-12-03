import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Badge, Button, Card, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { clinicDateTime } from "@/features/care/time";
import { canCancel, countdown, ENDING_TEXT, isLive, progress, seconds, visitTone } from "../logic";
import type { PatientVisit } from "../types";

/** One home visit: where it stands, who is coming and when, and what the doctor wrote at the end. */
export function VisitTracker({
  visit,
  onCancel,
  cancelling = false,
}: {
  visit: PatientVisit;
  onCancel?: () => void;
  cancelling?: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  const waiting = visit.status === "offered" && visit.offer_expires_at !== null;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const ending = ENDING_TEXT[visit.status];
  return (
    <Card accessibilityLabel={`Home visit, ${visit.status_label}`}>
      <View style={styles.row}>
        <Badge label={visit.status_label} tone={visitTone(visit.status)} />
        <Text variant="small" tone="textMuted">{`Sent ${clinicDateTime(visit.created_at)} (PKT)`}</Text>
      </View>

      {visit.status === "offered" ? (
        <View style={styles.group}>
          <Text>
            {visit.offered_to_count > 1
              ? `Asking ${visit.offered_to_count} doctors near you. The first to accept takes the visit.`
              : "Asking a doctor near you."}
          </Text>
          {waiting && seconds(visit.offer_expires_at, now) > 0 ? (
            <Text
              variant="small"
              tone="textMuted"
            >{`Waiting for an answer: ${countdown(visit.offer_expires_at, now)}`}</Text>
          ) : null}
        </View>
      ) : null}

      {visit.doctor ? (
        <View style={styles.group}>
          <Text variant="bodyMedium">{visit.doctor.name}</Text>
          <Text variant="small" tone="textMuted">
            {[visit.doctor.specialty, visit.doctor.hospital].filter(Boolean).join(" · ")}
          </Text>
          {visit.eta ? <Text>{`Arriving in about ${visit.eta.minutes} minutes (${visit.eta.label}).`}</Text> : null}
        </View>
      ) : null}

      {ending ? <Text tone="textMuted">{ending}</Text> : null}
      {visit.status === "referred_emergency" ? (
        <Text tone="danger" variant="bodyMedium">
          {visit.emergency_notice ?? "Call 1122 or go to the nearest emergency department."}
        </Text>
      ) : null}

      {isLive(visit) || visit.status === "closed" ? (
        <View style={styles.group} accessibilityLabel="Steps of the visit">
          {progress(visit).map((step) => (
            <Text key={step.key} variant="small" tone={step.done ? "text" : "textMuted"}>
              {`${step.done ? "✓" : "○"} ${step.label}${step.at && step.key !== "offered" ? ` · ${clinicDateTime(step.at)}` : ""}`}
            </Text>
          ))}
        </View>
      ) : null}

      <View style={styles.group}>
        <Text variant="label">Reason</Text>
        <Text>{visit.reason}</Text>
        <Text variant="label">Address</Text>
        <Text>{visit.address_text}</Text>
        <Text variant="small" tone="textMuted">{`Location: ${visit.location}`}</Text>
      </View>

      {visit.summary ? (
        <View style={styles.group}>
          <Text variant="title">The doctor&apos;s note</Text>
          <Text variant="label">Findings</Text>
          <Text>{visit.summary.findings}</Text>
          <Text variant="label">Advice</Text>
          <Text>{visit.summary.advice}</Text>
          <Text variant="label">Follow-up</Text>
          <Text>{visit.summary.follow_up}</Text>
        </View>
      ) : null}

      {onCancel && canCancel(visit) ? (
        <Button title="Cancel this request" variant="danger" onPress={onCancel} loading={cancelling} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: Spacing.sm },
  group: { gap: Spacing.xs },
});
