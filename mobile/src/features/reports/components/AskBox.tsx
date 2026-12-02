import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Chip, Input, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { reportsApi } from "../api";
import type { Answer, AskTurn } from "../types";

const MAX_HISTORY = 12; // the server accepts at most this many earlier turns
const MAX_TURN = 1500;

/** The conversation about one report: what was asked, what came back, and a way to ask more. */
export function useReportChat(reportId: number) {
  const api = useApi();
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [last, setLast] = useState<Answer | null>(null);

  const mutation = useMutation({
    mutationFn: async ({ text, topic }: { text: string; topic?: string }) => {
      const history = turns.slice(-MAX_HISTORY).map((turn) => ({ ...turn, text: turn.text.slice(0, MAX_TURN) }));
      return {
        text,
        answer: await reportsApi.ask(api, reportId, { question: text, ...(topic ? { topic } : {}), history }),
      };
    },
    onSuccess: ({ text, answer }) => {
      setTurns((current) => [...current, { role: "patient", text }, { role: "assistant", text: answer.answer }]);
      setLast(answer);
    },
  });

  return {
    turns,
    last,
    asking: mutation.isPending,
    failed: mutation.isError ? errorText(mutation.error, "The question could not be answered. Try again.") : null,
    /** Asks a question; ignored while another is being answered or when it is too short to mean anything. */
    ask(text: string, topic?: string) {
      const clean = text.trim();
      if (clean.length < 3 || mutation.isPending) return false;
      mutation.mutate({ text: clean, topic });
      return true;
    },
  };
}

export type ReportChat = ReturnType<typeof useReportChat>;

export function AskBox({
  chat,
  suggestions,
  disclaimer,
}: {
  chat: ReportChat;
  suggestions: string[];
  disclaimer: string;
}) {
  const [question, setQuestion] = useState("");
  const followups = chat.last?.followups?.length ? chat.last.followups : chat.turns.length === 0 ? suggestions : [];
  const tooShort = question.trim().length > 0 && question.trim().length < 3;

  function send(text: string) {
    if (chat.ask(text)) setQuestion("");
  }

  return (
    <Card accessibilityLabel="Ask about this report">
      <Text variant="title">Ask about this report</Text>
      <Text variant="small" tone="textMuted">
        Answers come from your report and fixed rules. They are advisory and not a diagnosis.
      </Text>
      {chat.turns.map((turn, index) => (
        <View
          key={index}
          style={styles.turn}
          accessibilityLabel={`${turn.role === "patient" ? "You" : "Answer"}: ${turn.text}`}
        >
          <Text variant="caption" tone="textMuted">
            {turn.role === "patient" ? "You" : "Answer"}
          </Text>
          <Text variant="small">{turn.text}</Text>
        </View>
      ))}
      {chat.last?.emergency ? (
        <Alert tone="error" title="This may be urgent">
          If you feel very unwell, call 1122 or go to the nearest emergency department now.
        </Alert>
      ) : null}
      {chat.failed ? <Alert tone="error">{chat.failed}</Alert> : null}
      {followups.length > 0 ? (
        <View style={styles.chips}>
          {followups.map((text) => (
            <Chip key={text} label={text} onPress={() => send(text)} />
          ))}
        </View>
      ) : null}
      <Input
        label="Your question"
        value={question}
        onChangeText={setQuestion}
        error={tooShort ? "Write your question in a few words." : null}
        maxLength={500}
        multiline
        editable={!chat.asking}
      />
      <Button title="Ask" onPress={() => send(question)} loading={chat.asking} disabled={question.trim().length < 3} />
      <Text variant="caption" tone="textMuted">
        {chat.last?.disclaimer ?? disclaimer}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  turn: { gap: 2, paddingVertical: Spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
