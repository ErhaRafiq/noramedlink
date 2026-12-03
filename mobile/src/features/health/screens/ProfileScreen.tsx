import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Switch, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Button, Card, Chip, DateField, Input, Screen, SegmentedControl, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { errorText } from "@/lib/errors-text";
import { isPastDate } from "@/features/auth/validation";
import { useApi, useSession } from "@/session/session";
import { healthApi } from "../api";
import { keys, useProfile, useRefresh } from "../queries";
import type { Profile } from "../types";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDERS = [
  { value: "Female", label: "Female" },
  { value: "Male", label: "Male" },
  { value: "Other", label: "Other" },
] as const;

type Form = {
  full_name: string;
  phone: string;
  email_reminders: boolean;
  date_of_birth: string;
  gender: string;
  city: string;
  address: string;
  blood_group: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
};

function initial(profile: Profile): Form {
  const patient = profile.patient;
  return {
    full_name: profile.account.full_name,
    phone: profile.account.phone,
    email_reminders: profile.account.email_reminders,
    date_of_birth: patient?.date_of_birth ?? "",
    gender: patient ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1).toLowerCase() : "",
    city: patient?.city ?? "",
    address: patient?.address ?? "",
    blood_group: patient?.blood_group ?? "",
    emergency_contact_name: patient?.emergency_contact_name ?? "",
    emergency_contact_phone: patient?.emergency_contact_phone ?? "",
  };
}

export function validateProfile(form: Form, today = new Date()): Partial<Record<keyof Form, string>> {
  const errors: Partial<Record<keyof Form, string>> = {};
  if (form.full_name.trim().length < 2) errors.full_name = "Enter your full name.";
  if (form.phone.trim().length < 7) errors.phone = "Enter a phone number.";
  if (!isPastDate(form.date_of_birth, today)) errors.date_of_birth = "Enter your date of birth.";
  if (!form.gender) errors.gender = "Select an option.";
  if (form.emergency_contact_phone.trim() && form.emergency_contact_phone.trim().length < 7)
    errors.emergency_contact_phone = "Enter a full phone number, or leave it empty.";
  return errors;
}

export function ProfileScreen() {
  const query = useProfile();
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Async query={query}>{(profile) => <ProfileForm profile={profile} />}</Async>
    </Screen>
  );
}

function ProfileForm({ profile }: { profile: Profile }) {
  const api = useApi();
  const { refreshUser } = useSession();
  const refresh = useRefresh();
  const colors = useTheme();
  const [form, setForm] = useState<Form>(() => initial(profile));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [saved, setSaved] = useState(false);
  const isPatient = profile.patient !== null;

  const save = useMutation({
    mutationFn: async () => {
      await healthApi.updateAccount(api, {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        email_reminders: form.email_reminders,
      });
      if (isPatient) {
        await healthApi.updatePatientProfile(api, {
          date_of_birth: form.date_of_birth,
          gender: form.gender,
          city: form.city.trim() || null,
          address: form.address.trim() || null,
          blood_group: form.blood_group || null,
          emergency_contact_name: form.emergency_contact_name.trim() || null,
          emergency_contact_phone: form.emergency_contact_phone.trim() || null,
        });
      }
    },
    onSuccess: async () => {
      await Promise.all([refresh(keys.profile, keys.bodySummary), refreshUser()]);
      setSaved(true);
    },
  });

  function set<K extends keyof Form>(name: K, value: Form[K]) {
    setForm((current) => ({ ...current, [name]: value }));
    setSaved(false);
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function submit() {
    const found = validateProfile(isPatient ? form : { ...form, date_of_birth: "2000-01-01", gender: "Other" });
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  }

  return (
    <>
      <Card>
        <Text variant="title">Your details</Text>
        <Input
          label="Full name"
          value={form.full_name}
          onChangeText={(v) => set("full_name", v)}
          error={errors.full_name}
          autoCapitalize="words"
          autoComplete="name"
        />
        <Input
          label="Phone number"
          value={form.phone}
          onChangeText={(v) => set("phone", v)}
          error={errors.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text variant="label">E-mail reminders</Text>
            <Text variant="small" tone="textMuted">
              An e-mail 5 minutes before each appointment.
            </Text>
          </View>
          <Switch
            accessibilityLabel="E-mail reminders"
            value={form.email_reminders}
            onValueChange={(v) => set("email_reminders", v)}
            trackColor={{ true: colors.primary }}
          />
        </View>
        <Text
          variant="small"
          tone="textMuted"
        >{`E-mail: ${profile.account.email}${profile.account.email_verified ? "" : " (not confirmed yet)"}`}</Text>
      </Card>

      {isPatient ? (
        <Card>
          <Text variant="title">About you</Text>
          <DateField
            label="Date of birth"
            value={form.date_of_birth}
            onChange={(v) => set("date_of_birth", v)}
            error={errors.date_of_birth}
          />
          <SegmentedControl
            label="Gender"
            options={[...GENDERS]}
            value={form.gender as "Female" | "Male" | "Other" | ""}
            onChange={(v) => set("gender", v)}
            error={errors.gender}
          />
          <Input label="City" value={form.city} onChangeText={(v) => set("city", v)} autoCapitalize="words" />
          <Input label="Address" value={form.address} onChangeText={(v) => set("address", v)} />
          <View style={styles.group}>
            <Text variant="label">Blood group</Text>
            <Text variant="small" tone="textMuted">
              Optional. Helpful in an emergency.
            </Text>
            <View style={styles.chips}>
              {BLOOD_GROUPS.map((group) => (
                <Chip
                  key={group}
                  label={group}
                  selected={form.blood_group === group}
                  onPress={() => set("blood_group", form.blood_group === group ? "" : group)}
                />
              ))}
            </View>
          </View>
          <Text
            variant="small"
            tone="textMuted"
          >{`CNIC: ${profile.patient?.cnic_masked ?? ""} (never shown in full)`}</Text>
        </Card>
      ) : null}

      {isPatient ? (
        <Card>
          <Text variant="title">Emergency contact</Text>
          <Input
            label="Contact name"
            value={form.emergency_contact_name}
            onChangeText={(v) => set("emergency_contact_name", v)}
            autoCapitalize="words"
          />
          <Input
            label="Contact phone"
            value={form.emergency_contact_phone}
            onChangeText={(v) => set("emergency_contact_phone", v)}
            error={errors.emergency_contact_phone}
            keyboardType="phone-pad"
          />
        </Card>
      ) : null}

      {save.isError ? <Alert tone="error">{errorText(save.error)}</Alert> : null}
      {saved ? <Alert tone="success">Your details were saved.</Alert> : null}
      <Button title="Save changes" onPress={submit} loading={save.isPending} />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  grow: { flex: 1, gap: 2 },
  group: { gap: Spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
