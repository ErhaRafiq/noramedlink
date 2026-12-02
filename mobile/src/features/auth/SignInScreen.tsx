import { Link } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Input, Screen, Text, TextLink } from "@/components/ui";
import type { InputHandle } from "@/components/ui/Input";
import { Spacing } from "@/constants/theme";
import { isApiError } from "@/lib/api/errors";
import { useSession } from "@/session/session";
import { AuthHeader } from "./AuthHeader";
import { isEmail } from "./validation";

export function SignInScreen() {
  const { signIn, state } = useSession();
  const passwordRef = useRef<InputHandle>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const ended = state.status === "signedOut" && state.ended;
  const emailProblem = touched && !isEmail(email) ? "Enter your e-mail address." : null;
  const passwordProblem = touched && !password ? "Enter your password." : null;

  async function submit() {
    setTouched(true);
    if (busy || !isEmail(email) || !password) return;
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
      <AuthHeader subtitle="Sign in to your account" />

      {ended && !error ? (
        <Alert tone="info" title="Your session ended">
          Sign in again to continue.
        </Alert>
      ) : null}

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
        <Link href="/forgot-password" asChild>
          <TextLink title="Forgot your password?" />
        </Link>
      </Card>

      <View style={styles.footer}>
        <Text tone="textMuted">New to Nora MedLink?</Text>
        <Link href="/sign-up" asChild>
          <TextLink title="Create an account" />
        </Link>
      </View>

      <Text variant="caption" tone="textMuted" style={styles.note}>
        Nora MedLink is an academic prototype and not an emergency service. In an emergency call 1122.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.md },
  footer: { alignItems: "center", gap: Spacing.xs },
  note: { textAlign: "center" },
});
