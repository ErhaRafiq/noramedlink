import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { Alert, Button, Card, Input, Screen, Text } from "@/components/ui";
import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { DoctorCard } from "@/features/care/components/DoctorCard";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { symptomsApi } from "./api";
import type { SymptomCheck } from "./types";

export const EMERGENCY_NUMBER = "1122";

/** The emergency notice: shown with no doctors and no booking, and a button that dials 1122. */
export function EmergencyNotice({ notice, signs = [] }: { notice: string; signs?: string[] }) {
  const colors = useTheme();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[styles.emergency, { borderColor: colors.danger, backgroundColor: colors.surface }]}
    >
      <Text variant="title" tone="danger">
        This may be an emergency
      </Text>
      <Text variant="bodyMedium">{notice}</Text>
      {signs.length > 0 ? (
        <View>
          <Text variant="small">Warning signs found in what you wrote:</Text>
          {signs.map((sign) => (
            <Text key={sign} variant="small">{`• ${sign}`}</Text>
          ))}
        </View>
      ) : null}
      <Text variant="small" tone="textMuted">
        This app is not an ambulance or an emergency service. Do not wait for a reply here.
      </Text>
      <Button
        title={`Call ${EMERGENCY_NUMBER}`}
        variant="danger"
        fullWidth={false}
        onPress={() => void Linking.openURL(`tel:${EMERGENCY_NUMBER}`)}
      />
    </View>
  );
}

/**
 * Describe symptoms in words; the server's fixed rules answer with the kind of doctor to see first, or the emergency notice.
 * Never a diagnosis. A red flag shows the notice and nothing else: no doctors, no booking.
 */
export function SymptomCheckerScreen() {
  const api = useApi();
  const [text, setText] = useState("");
  const check = useMutation({ mutationFn: (value: string) => symptomsApi.check(api, value) });
  const result: SymptomCheck | undefined = check.data;
  const tooShort = text.trim().length < 3;

  return (
    <Screen>
      <Text variant="heading" accessibilityRole="header">
        Recommend a specialist
      </Text>
      <Text tone="textMuted">
        Describe what you feel, in your own words. It suggests which kind of doctor to see first. It is not a diagnosis.
      </Text>
      <Alert tone="info">If this is an emergency, call 1122 or go to the nearest emergency department now.</Alert>

      <Input
        label="What are you feeling?"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={1000}
        placeholder="For example: a sore throat and a mild fever since yesterday"
        editable={!check.isPending}
        helper="Do not include your name or phone number."
      />
      <Button title="Check symptoms" onPress={() => check.mutate(text)} loading={check.isPending} disabled={tooShort} />

      {check.isError ? (
        <Alert tone="error">{errorText(check.error, "The check could not be done. Try again.")}</Alert>
      ) : null}

      {result?.emergency ? (
        <EmergencyNotice
          notice={result.emergency_notice ?? "Call 1122 or go to the nearest emergency department."}
          signs={result.warning_signs}
        />
      ) : null}

      {result && !result.emergency ? (
        <View style={styles.group} accessibilityLiveRegion="polite">
          <Text variant="title">Who to see first</Text>
          {result.suggestions.map((suggestion) => (
            <Card key={suggestion.specialty}>
              <Text variant="bodyMedium">{suggestion.specialty}</Text>
              <Text tone="textMuted">{suggestion.plain}</Text>
              {suggestion.fallback ? (
                <Text variant="small" tone="textMuted">
                  Nothing in your words pointed to a particular specialty, so this is a general starting point.
                </Text>
              ) : suggestion.matched.length > 0 ? (
                <Text variant="small" tone="textMuted">{`Because you wrote: ${suggestion.matched.join(", ")}`}</Text>
              ) : null}
              {suggestion.doctors.length === 0 ? (
                <Text variant="small" tone="textMuted">
                  No approved doctor of this kind is listed right now.
                </Text>
              ) : (
                <View style={styles.group}>
                  {suggestion.doctors.map((doctor) => (
                    <DoctorCard key={doctor.id} doctor={doctor} />
                  ))}
                </View>
              )}
            </Card>
          ))}
          <Text variant="small" tone="textMuted">
            {result.advisory}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  emergency: { gap: Spacing.sm, borderWidth: 2, borderRadius: Radius.card, padding: Spacing.md },
});
