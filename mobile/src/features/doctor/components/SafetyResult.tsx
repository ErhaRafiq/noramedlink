import { StyleSheet, View } from "react-native";

import { Button, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { MedicationCheck, RankedAlternative, SafetyAlert } from "../types";

export const SEVERITY_LABEL: Record<string, string> = {
  contraindicated: "Contraindicated",
  major: "Major",
  moderate: "Moderate",
  minor: "Minor",
  info: "Info",
};

const PREGNANCY: Record<MedicationCheck["context"]["pregnancy"], string> = {
  pregnant: "pregnant",
  not_pregnant: "not pregnant",
  not_recorded: "not recorded",
};

/** One alert from the fixed rules: what, why (the rule and the record), what to do, and the source. */
export function AlertCard({ alert }: { alert: SafetyAlert }) {
  const colors = useTheme();
  const border =
    alert.level === "HIGH_RISK" ? colors.danger : alert.level === "CAUTION" ? colors.warning : colors.border;
  return (
    <View
      accessibilityLabel={`${SEVERITY_LABEL[alert.severity] ?? alert.severity}: ${alert.title}`}
      style={[styles.alert, { borderColor: border, backgroundColor: colors.surface }]}
    >
      <Text variant="bodyMedium">{`${SEVERITY_LABEL[alert.severity] ?? alert.severity} · ${alert.title}`}</Text>
      <Text>{alert.effect}</Text>
      <Text variant="small">{`What to do: ${alert.management}`}</Text>
      {alert.evidence.length > 0 ? (
        <Text variant="small" tone="textMuted">{`Why: ${alert.evidence.join("; ")}`}</Text>
      ) : null}
      {alert.sources.length > 0 ? (
        <Text variant="small" tone="textMuted">{`Source: ${alert.sources.map((s) => s.label).join("; ")}`}</Text>
      ) : null}
    </View>
  );
}

function Alternative({ alternative, onUse }: { alternative: RankedAlternative; onUse: () => void }) {
  const colors = useTheme();
  const worst = alternative.alerts.find((a) => a.level !== "INFO");
  return (
    <View style={[styles.alert, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text variant="bodyMedium">{`${alternative.rank}. ${alternative.medicine}`}</Text>
      <Text variant="small" tone="textMuted">{`For ${alternative.use}. ${alternative.reason}`}</Text>
      <Text variant="small">{`Score ${Math.round(alternative.score * 100)} out of 100`}</Text>
      <Text variant="small" tone={worst ? "warning" : "textMuted"}>
        {worst ? `Still flags: ${worst.title}` : "No rule alert for this patient."}
      </Text>
      <Button
        title="Use instead"
        variant="secondary"
        fullWidth={false}
        accessibilityLabel={`Use ${alternative.medicine} instead`}
        onPress={onUse}
      />
    </View>
  );
}

/** What the check used, so the doctor can see what each alert rests on. Missing data is named, never read as fine. */
export function ContextSummary({ context }: { context: MedicationCheck["context"] }) {
  const w = context.weight;
  const lines = [
    `Weight: ${
      w
        ? `${w.value} kg on ${w.date} (entered by ${w.entered_by})${w.current ? "" : `, older than ${w.max_age_days} days, not used for the per-kg dose check`}`
        : "not recorded (needed for the dose check)"
    }`,
    `Pregnancy: ${PREGNANCY[context.pregnancy]}`,
    `Current medicines: ${context.medicines.map((m) => m.name).join(", ") || "none recorded"}`,
    `Conditions: ${context.conditions.map((c) => c.name).join(", ") || "none mentioned"}`,
    `Allergies: ${
      context.allergies.map((a) => a.name).join(", ") ||
      (context.allergy_status === "none_recorded" ? "none recorded by the patient" : "not recorded")
    }`,
    `Labs: ${context.labs.map((l) => `${l.test} ${l.value} ${l.unit}`).join(", ") || "no eGFR, potassium or creatinine"}`,
  ];
  return (
    <View style={styles.group} accessibilityLabel="What the check used">
      <Text variant="label">What the check used</Text>
      {lines.map((line) => (
        <Text key={line} variant="small">
          {line}
        </Text>
      ))}
    </View>
  );
}

/** The whole answer of a check. "No rule alerts" is never "safe": the server's note says so too. */
export function SafetyResult({
  check,
  onUseAlternative,
}: {
  check: MedicationCheck;
  onUseAlternative: (original: string, replacement: string) => void;
}) {
  return (
    <View style={styles.group} accessibilityLiveRegion="polite">
      <Text variant="title">Check result</Text>
      <ContextSummary context={check.context} />
      {check.items.map((item, index) => {
        const shown = item.alerts;
        return (
          <View key={`${item.medicine}-${index}`} style={styles.group}>
            <Text variant="bodyMedium">{item.medicine}</Text>
            {!item.resolved.known ? (
              <Text variant="small" tone="warning">
                This name is not in the check&apos;s knowledge, so it could not be checked against the rules.
              </Text>
            ) : null}
            {shown.length === 0 ? (
              <Text variant="small" tone="textMuted">
                No rule alerts for this patient. That is not a statement that it is safe.
              </Text>
            ) : (
              shown.map((alert) => <AlertCard key={alert.id} alert={alert} />)
            )}
            {item.alternatives.length > 0 ? (
              <View style={styles.group}>
                <Text variant="label">Alternatives, best first</Text>
                {item.alternatives.map((alt) => (
                  <Alternative
                    key={alt.medicine}
                    alternative={alt}
                    onUse={() => onUseAlternative(item.medicine, alt.medicine)}
                  />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      <Text variant="small" tone="textMuted">
        {check.note}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  alert: { borderWidth: 2, borderRadius: Radius.card, padding: Spacing.md, gap: Spacing.xs },
});
