import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Badge, Button, Card, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { POSITION } from "../labels";
import { useExplanation } from "../queries";
import type { ExplainResult, Explanation } from "../types";
import { AskBox, useReportChat } from "./AskBox";
import { ResultGauge } from "./ResultGauge";

/**
 * The report in everyday words: where each result sits, what it is, what a higher or lower one can be linked to, and a box
 * to ask for more. Written by fixed rules from the report, never a diagnosis.
 */
/** `alreadyShown`: alert texts the page shows above, so the same sentence is not repeated here. */
export function ExplanationView({ reportId, alreadyShown = [] }: { reportId: number; alreadyShown?: string[] }) {
  const query = useExplanation(reportId);
  return (
    <Card accessibilityLabel="Your report in simple words">
      <Text variant="title" accessibilityRole="header">
        Your report in simple words
      </Text>
      <Async
        query={query}
        placeholder={
          <View accessibilityRole="progressbar" accessibilityLabel="Explaining your report" style={styles.group}>
            <Skeleton height={56} />
            <Skeleton height={96} />
          </View>
        }
      >
        {(explanation) => <Body reportId={reportId} explanation={explanation} alreadyShown={alreadyShown} />}
      </Async>
    </Card>
  );
}

function Body({
  reportId,
  explanation,
  alreadyShown,
}: {
  reportId: number;
  explanation: Explanation;
  alreadyShown: string[];
}) {
  const attention = explanation.attention.filter(
    (item) => !alreadyShown.some((text) => text.trim() === item.text.trim()),
  );
  const chat = useReportChat(reportId);
  return (
    <View style={styles.group}>
      <Alert tone="info" title="Written by a computer program, not a doctor">
        {explanation.disclaimer}
      </Alert>
      <Text>{explanation.headline}</Text>

      {attention.map((item) => (
        <Alert key={item.text} tone={item.urgent ? "error" : "warning"}>
          {item.text}
        </Alert>
      ))}

      {explanation.results.length > 0 ? (
        <View style={styles.group}>
          <Text variant="label">Your results, one by one</Text>
          {explanation.results.map((result) => (
            <ResultRow
              key={result.key}
              result={result}
              busy={chat.asking}
              onMore={() => chat.ask(`Explain my ${result.name} result in more detail`, result.key)}
            />
          ))}
        </View>
      ) : null}

      {explanation.insights.map((insight) => (
        <Card key={insight.title}>
          <Text variant="label">{insight.title}</Text>
          <Text variant="small">{insight.text}</Text>
        </Card>
      ))}

      {explanation.conditions.length > 0 || explanation.medicines.length > 0 ? (
        <View style={styles.group}>
          <Text variant="label">Also mentioned in the report</Text>
          {explanation.conditions.map((condition) => (
            <Text key={condition.medical_name} variant="small">
              <Text variant="small" style={styles.bold}>
                {condition.name}
              </Text>
              {condition.explain ? `: ${condition.explain}` : ""}
            </Text>
          ))}
          {explanation.medicines.map((medicine) => (
            <Text key={medicine.name} variant="small">
              <Text variant="small" style={styles.bold}>
                {medicine.name}
              </Text>
              {`${medicine.details ? ` (${medicine.details})` : ""}${medicine.stopped ? " - the report says this was stopped." : " - listed in the report."}`}
            </Text>
          ))}
        </View>
      ) : null}

      <Glossary items={explanation.glossary} />

      {explanation.questions.length > 0 ? (
        <View style={styles.group}>
          <Text variant="label">Questions you could ask your doctor</Text>
          {explanation.questions.map((question) => (
            <Text key={question} variant="small">{`• ${question}`}</Text>
          ))}
        </View>
      ) : null}

      {explanation.readable ? (
        <AskBox chat={chat} suggestions={explanation.suggestions} disclaimer={explanation.disclaimer} />
      ) : null}
    </View>
  );
}

function ResultRow({ result, busy, onMore }: { result: ExplainResult; busy: boolean; onMore: () => void }) {
  const position = POSITION[result.position] ?? POSITION.unknown;
  return (
    <Card accessibilityLabel={`${result.name}${result.printed ? `, ${result.printed}` : ""}. ${position.label}.`}>
      <Text variant="bodyMedium">{result.name}</Text>
      {result.name.toLowerCase() !== result.medical_name.toLowerCase() ? (
        <Text variant="caption" tone="textMuted">{`Written on your report as "${result.medical_name}"`}</Text>
      ) : null}
      {result.printed ? <Text variant="bodyMedium">{result.printed}</Text> : null}
      <Badge label={position.label} tone={result.urgent ? "danger" : position.tone} />
      {result.gauge ? <ResultGauge gauge={result.gauge} label={`${result.name}: ${result.where}`} /> : null}
      <Text variant="small">{result.where}</Text>
      {result.what_it_is ? (
        <Text variant="small" tone="textMuted">
          {result.what_it_is}
        </Text>
      ) : null}
      {result.meaning ? <Text variant="small">{result.meaning}</Text> : null}
      {result.note ? (
        <Text variant="caption" tone="textMuted">
          {result.note}
        </Text>
      ) : null}
      {result.urgent && result.urgent_note ? <Alert tone="error">{result.urgent_note}</Alert> : null}
      <Button
        title={`Explain ${result.name.toLowerCase()} more`}
        variant="ghost"
        fullWidth={false}
        onPress={onMore}
        disabled={busy}
      />
    </Card>
  );
}

function Glossary({ items }: { items: Explanation["glossary"] }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <View style={styles.group}>
      <Button
        title={open ? "Hide the words used in the report" : "Words used in the report"}
        variant="secondary"
        onPress={() => setOpen(!open)}
      />
      {open
        ? items.map((item) => (
            <View key={item.term}>
              <Text variant="label">{`${item.term} - ${item.plain}`}</Text>
              <Text variant="small" tone="textMuted">
                {item.explain}
              </Text>
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  bold: { fontFamily: "Inter_600SemiBold" },
});
