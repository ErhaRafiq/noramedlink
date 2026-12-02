import { Link, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, Input, Screen, Text, TextLink } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { isApiError } from "@/lib/api/errors";
import { useSession } from "@/session/session";
import { forgotPassword, resetPassword } from "./api";
import { AuthHeader } from "./AuthHeader";
import { isEmail, MIN_PASSWORD_LENGTH, validateReset, type Errors, type ResetValues } from "./validation";

/** The server allows a new code once a minute. */
export const RESEND_SECONDS = 60;

type Step = "email" | "code" | "done";

/**
 * Forgot password in two steps: ask for a code by e-mail, then enter the 6-digit code with a new password. The first
 * step gives the same answer whether or not the address has an account, so it cannot be used to find out who is
 * registered. A password change signs the account out everywhere.
 */
export function ForgotPasswordScreen() {
  const { api } = useSession();
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [values, setValues] = useState<ResetValues>({ code: "", password: "", confirm: "" });
  const [errors, setErrors] = useState<Errors<ResetValues>>({});
  const [info, setInfo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function failed(problem: unknown, fallback: string) {
    if (isApiError(problem) && problem.kind === "rateLimited" && problem.retryAfter)
      setWait(Math.max(problem.retryAfter, 1));
    setError(isApiError(problem) ? problem.message : fallback);
  }

  async function requestCode() {
    if (busy || wait > 0) return;
    setError(null);
    if (!isEmail(email)) {
      setEmailError("Enter the e-mail address of your account.");
      return;
    }
    setEmailError(null);
    setBusy(true);
    try {
      const answer = await forgotPassword(api, email);
      setInfo(answer.message);
      setStep("code");
      setWait(RESEND_SECONDS);
    } catch (problem) {
      failed(problem, "The code could not be requested. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function changePassword() {
    if (busy) return;
    setError(null);
    const found = validateReset(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await resetPassword(api, { email, ...values });
      setStep("done");
    } catch (problem) {
      failed(problem, "The password could not be changed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function update<K extends keyof ResetValues>(name: K, value: string) {
    setValues((current) => ({ ...current, [name]: name === "code" ? value.replace(/\D/g, "") : value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  if (step === "done") {
    return (
      <Screen center>
        <AuthHeader subtitle="Password reset" />
        <Alert tone="success" title="Your password was changed">
          You were signed out everywhere. Sign in with your new password.
        </Alert>
        <Button title="Go to sign in" onPress={() => router.replace("/sign-in")} />
      </Screen>
    );
  }

  return (
    <Screen center>
      <AuthHeader subtitle={step === "email" ? "Reset your password" : "Enter the code we sent you"} />

      {step === "email" ? (
        <Card style={styles.form}>
          <Text tone="textMuted">Enter the e-mail address of your account and we will send you a 6-digit code.</Text>
          <Input
            label="Email"
            value={email}
            onChangeText={setEmail}
            error={emailError}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="go"
            onSubmitEditing={requestCode}
          />
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button
            title={wait > 0 ? `Wait ${wait} s to ask again` : "Send me a code"}
            onPress={requestCode}
            loading={busy}
            disabled={wait > 0}
          />
        </Card>
      ) : (
        <Card style={styles.form}>
          <Alert
            tone="info"
            title="Check your e-mail"
          >{`${info} It was sent to ${email.trim().toLowerCase()}. Look in your spam folder if it does not arrive in a minute.`}</Alert>
          <Input
            label="6-digit code"
            value={values.code}
            onChangeText={(v) => update("code", v)}
            error={errors.code}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            placeholder="123456"
          />
          <Input
            label="New password"
            value={values.password}
            onChangeText={(v) => update("password", v)}
            error={errors.password}
            helper={`At least ${MIN_PASSWORD_LENGTH} characters.`}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Input
            label="Confirm new password"
            value={values.confirm}
            onChangeText={(v) => update("confirm", v)}
            error={errors.confirm}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={changePassword}
          />
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Button title="Change password" onPress={changePassword} loading={busy} />
          <Button
            title={wait > 0 ? `Send a new code in ${wait} s` : "Send a new code"}
            variant="secondary"
            onPress={requestCode}
            disabled={wait > 0 || busy}
          />
        </Card>
      )}

      <View style={styles.footer}>
        <Link href="/sign-in" asChild>
          <TextLink title="Back to sign in" />
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.md },
  footer: { alignItems: "center" },
});
