import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Alert, Button, Text } from "@/components/ui";
import { GradientFill } from "@/components/ui/GradientFill";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";

type Turn = {
  role: "user" | "assistant";
  text: string;
  emergency?: boolean;
  links?: { label: string; href: string }[];
};
type Reply = {
  answer: string;
  source: string;
  emergency: boolean;
  suggestions: { label: string; href: string }[];
  disclaimer: string;
};

/** How far above the screen bottom the pill sits: clear of the tab bar. */
const HELP_BOTTOM = 78;

const START =
  "Hi, I can help with how to use Nora MedLink and general health information. I never see your records and can't give a diagnosis or a dose.";

/** A floating help button and a chat sheet. The chat is given only what the patient types; it never reads a record. */
export function HelpChat() {
  const colors = useTheme();
  const insets = useSafeAreaInsets();
  const api = useApi();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const list = useRef<FlatList<Turn>>(null);

  async function send() {
    const message = text.trim();
    if (message.length < 2 || busy) return;
    setProblem(null);
    const history = turns.slice(-10).map((t) => ({ role: t.role, text: t.text }));
    setTurns((t) => [...t, { role: "user", text: message }]);
    setText("");
    setBusy(true);
    try {
      const reply = await api.post<Reply>("/patient/help-chat", { message, history });
      setNote(reply.disclaimer);
      setTurns((t) => [
        ...t,
        { role: "assistant", text: reply.answer, emergency: reply.emergency, links: reply.suggestions },
      ]);
    } catch (error) {
      setProblem(errorText(error, "The help chat could not answer. Try again in a moment."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <View pointerEvents="box-none" style={[styles.fabWrap, { bottom: insets.bottom + HELP_BOTTOM }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open help chat"
          onPress={() => setOpen(true)}
          style={[styles.pillEdge, { backgroundColor: colors.primaryDark }]}
        >
          <View style={styles.pill}>
            <GradientFill />
            <MaterialCommunityIcons name="robot-outline" size={22} color={colors.onPrimary} />
            <Text variant="bodyMedium" style={[styles.pillText, { color: colors.onPrimary }]}>
              Help chat
            </Text>
          </View>
        </Pressable>
      </View>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={styles.header}>
            <Text variant="title" accessibilityRole="header">
              Help chat
            </Text>
            <Button title="Close" variant="ghost" fullWidth={false} onPress={() => setOpen(false)} />
          </View>
          <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <FlatList
              ref={list}
              data={turns}
              keyExtractor={(_, i) => String(i)}
              contentContainerStyle={styles.messages}
              onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
              ListHeaderComponent={<Text tone="textMuted">{START}</Text>}
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.bubble,
                    item.role === "user" ? styles.mine : styles.theirs,
                    {
                      backgroundColor: item.role === "user" ? colors.primary : colors.surface,
                      borderColor: item.emergency ? colors.danger : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: item.role === "user" ? colors.onPrimary : colors.text }}>{item.text}</Text>
                  {item.links?.map((l) => (
                    <Button
                      key={l.href}
                      title={l.label}
                      variant="secondary"
                      fullWidth={false}
                      onPress={() => {
                        setOpen(false);
                        router.push(l.href as never);
                      }}
                    />
                  ))}
                </View>
              )}
            />
            {busy ? (
              <Text variant="small" tone="textMuted" style={styles.pad}>
                Thinking...
              </Text>
            ) : null}
            {problem ? (
              <View style={styles.pad}>
                <Alert tone="error">{problem}</Alert>
              </View>
            ) : null}
            {note ? (
              <Text variant="caption" tone="textMuted" style={styles.pad}>
                {note}
              </Text>
            ) : null}
            <View style={[styles.inputRow, { borderTopColor: colors.border }]}>
              <TextInput
                accessibilityLabel="Your question"
                value={text}
                onChangeText={setText}
                placeholder="Ask how to use the app"
                placeholderTextColor={colors.textMuted}
                maxLength={1000}
                multiline
                style={[
                  styles.input,
                  { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surface },
                ]}
              />
              <Button title="Send" fullWidth={false} loading={busy} disabled={text.trim().length < 2} onPress={send} />
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fabWrap: { position: "absolute", right: Spacing.lg },
  pillEdge: { borderRadius: Radius.pill, paddingBottom: 4 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    minHeight: 48,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.pill,
    overflow: "hidden",
  },
  pillText: { fontFamily: "Nunito_700Bold" },
  sheet: { flex: 1 },
  fill: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
  },
  messages: { padding: Spacing.lg, gap: Spacing.md },
  bubble: { maxWidth: "88%", padding: Spacing.md, borderRadius: Radius.card, borderWidth: 1, gap: Spacing.sm },
  mine: { alignSelf: "flex-end" },
  theirs: { alignSelf: "flex-start" },
  pad: { paddingHorizontal: Spacing.lg },
  inputRow: { flexDirection: "row", gap: Spacing.sm, padding: Spacing.md, borderTopWidth: 1, alignItems: "flex-end" },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontFamily: "Nunito_400Regular",
    fontSize: 16,
  },
});
