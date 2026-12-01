import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Input, Screen, Text } from "@/components/ui";
import type { InputHandle } from "@/components/ui/Input";
import { Spacing } from "@/constants/theme";
import { isApiError } from "@/lib/api/errors";
import { useSession } from "@/session/session";

/** Phase 2 sign-in: enough to prove the session end to end. Phase 3 adds sign-up, e-mail confirmation and password reset. */
export function SignInScreen() {
  const { signIn } = useSession();
  const passwordRef = useRef<InputHandle>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const emailProblem = touched && !/^\S+@\S+\.\S+$/.test(email.trim()) ? "Enter your e-mail address." : null;
  const passwordProblem = touched && !password ? "Enter your password." : null;

  async function submit() {
    setTouched(true);
    if (busy || !/^\S+@\S+\.\S+$/.test(email.trim()) || !password) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (problem) {
      setError(isApiError(problem) ? problem.message : "Sign in failed. Try again.");
      setBusy(false);
    }
  }

  return (
    <Screen center>
      <View style={styles.brand}>
        <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no">
          <View style={[styles.bar, styles.vertical]} />
          <View style={[styles.bar, styles.horizontal]} />
        </View>
        <Text variant="heading" accessibilityRole="header">
          Nora MedLink
        </Text>
        <Text tone="textMuted">Sign in to your account</Text>
      </View>

      <Card style={styles.form}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={emailProblem}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <Input
          ref={passwordRef}
          label="Password"
          value={password}
          onChangeText={setPassword}
          error={passwordProblem}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Button title="Sign in" onPress={submit} loading={busy} />
      </Card>

      <Text variant="caption" tone="textMuted" style={styles.note}>
        Nora MedLink is an academic prototype and not an emergency service. In an emergency call 1122.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: "center", gap: Spacing.sm },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563EB",
  },
  bar: { position: "absolute", backgroundColor: "#FFFFFF", borderRadius: 4 },
  vertical: { width: 10, height: 30 },
  horizontal: { width: 30, height: 10 },
  form: { gap: Spacing.md },
  note: { textAlign: "center" },
});
