import { Link } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, DateField, Input, Screen, SegmentedControl, Text, TextLink } from "@/components/ui";
import type { InputHandle } from "@/components/ui/Input";
import { Spacing } from "@/constants/theme";
import { isApiError } from "@/lib/api/errors";
import { useSession } from "@/session/session";
import { signUp } from "./api";
import { AuthHeader } from "./AuthHeader";
import { PMDC_EXAMPLE } from "./pmdc";
import {
  buildSignupPayload,
  EMPTY_SIGNUP,
  MIN_PASSWORD_LENGTH,
  validateSignup,
  type Errors,
  type SignupRole,
  type SignupValues,
} from "./validation";

const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
] as const;

const ROLES = [
  { value: "patient", label: "Patient" },
  { value: "doctor", label: "Doctor" },
] as const;

/** Create a patient or doctor account. The new account is signed in at once, and asked to confirm its e-mail. */
export function SignUpScreen() {
  const { api, adopt } = useSession();
  const [values, setValues] = useState<SignupValues>(EMPTY_SIGNUP);
  const [errors, setErrors] = useState<Errors<SignupValues>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<InputHandle>(null);
  const phoneRef = useRef<InputHandle>(null);
  const passwordRef = useRef<InputHandle>(null);
  const confirmRef = useRef<InputHandle>(null);

  function set<K extends keyof SignupValues>(name: K, value: SignupValues[K]) {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function chooseRole(role: SignupRole) {
    setValues((current) => ({ ...current, role }));
    setErrors({});
    setFormError(null);
  }

  async function submit() {
    if (busy) return;
    setFormError(null);
    const found = validateSignup(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setFormError("Please fix the highlighted fields.");
      return;
    }
    setBusy(true);
    try {
      await adopt(await signUp(api, buildSignupPayload(values)));
    } catch (problem) {
      setFormError(isApiError(problem) ? problem.message : "Sign up failed. Try again.");
      setBusy(false);
    }
  }

  const doctor = values.role === "doctor";

  return (
    <Screen>
      <AuthHeader subtitle="Create your account" />

      <Card style={styles.form}>
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        <SegmentedControl label="I am a" options={[...ROLES]} value={values.role} onChange={chooseRole} />

        <Input
          label="Full name"
          value={values.full_name}
          onChangeText={(v) => set("full_name", v)}
          error={errors.full_name}
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
        <Input
          ref={emailRef}
          label="Email"
          value={values.email}
          onChangeText={(v) => set("email", v)}
          error={errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => phoneRef.current?.focus()}
        />
        <Input
          ref={phoneRef}
          label="Phone number"
          value={values.phone}
          onChangeText={(v) => set("phone", v)}
          error={errors.phone}
          placeholder="03XX XXXXXXX"
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <Input
          ref={passwordRef}
          label="Password"
          value={values.password}
          onChangeText={(v) => set("password", v)}
          error={errors.password}
          helper={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />
        <Input
          ref={confirmRef}
          label="Confirm password"
          value={values.confirm_password}
          onChangeText={(v) => set("confirm_password", v)}
          error={errors.confirm_password}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
        />

        {doctor ? (
          <>
            <Input
              label="PMDC/PMC registration number"
              value={values.pmdc_number}
              onChangeText={(v) => set("pmdc_number", v)}
              error={errors.pmdc_number}
              helper={`As printed on your PMDC certificate, for example ${PMDC_EXAMPLE} or 1815-AJK. An administrator checks it on the PMDC register.`}
              placeholder={PMDC_EXAMPLE}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <Input
              label="Specialization"
              value={values.specialization}
              onChangeText={(v) => set("specialization", v)}
              error={errors.specialization}
              placeholder="e.g. Cardiology"
              autoCapitalize="words"
            />
            <Input
              label="Hospital or clinic"
              value={values.hospital_name}
              onChangeText={(v) => set("hospital_name", v)}
              error={errors.hospital_name}
              autoCapitalize="words"
            />
            <Alert tone="info">An administrator checks your registration before patients can find or book you.</Alert>
          </>
        ) : (
          <>
            <Input
              label="CNIC number"
              value={values.cnic}
              onChangeText={(v) => set("cnic", v)}
              error={errors.cnic}
              placeholder="12345-1234567-1"
              keyboardType="number-pad"
              autoCorrect={false}
            />
            <DateField
              label="Date of birth"
              value={values.date_of_birth}
              onChange={(v) => set("date_of_birth", v)}
              error={errors.date_of_birth}
            />
            <SegmentedControl
              label="Gender"
              options={[...GENDERS]}
              value={values.gender as "female" | "male" | "other" | ""}
              onChange={(v) => set("gender", v)}
              error={errors.gender}
            />
          </>
        )}

        <Button title={busy ? "Creating your account…" : "Create account"} onPress={submit} loading={busy} />
      </Card>

      <View style={styles.footer}>
        <Text tone="textMuted">Already have an account?</Text>
        <Link href="/sign-in" asChild>
          <TextLink title="Sign in" />
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.md },
  footer: { alignItems: "center", gap: Spacing.xs },
});
