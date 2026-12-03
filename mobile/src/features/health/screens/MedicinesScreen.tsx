import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Async } from "@/components/Async";
import {
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  DateField,
  Input,
  Screen,
  SegmentedControl,
  Text,
  TimeField,
} from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { healthApi } from "../api";
import { formatDay, formatTime } from "../format";
import { useNotifier } from "../notifier-context";
import { keys, useMedications, useRefresh, useRemindersToday } from "../queries";
import {
  isCurrent,
  medicationPayload,
  nextOccurrence,
  REPEAT_LABEL,
  sortReminders,
  STATUS_LABEL,
  validateMedication,
  validateReminder,
  type MedicationErrors,
  type MedicationForm,
  type ReminderErrors,
  type ReminderRepeat,
} from "../reminders";
import type { MedicationSchedule, MedicineReminder } from "../types";

const PHONE_KEY = ["phone-reminders"] as const;

export function todayText(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function MedicinesScreen() {
  const today = useRemindersToday();
  const medications = useMedications();
  return (
    <Screen sensitive edges={["left", "right"]}>
      <Text variant="small" tone="textMuted">
        A reminder helps you remember. It does not change how a medicine should be taken: follow your doctor&apos;s
        instructions.
      </Text>
      <Text variant="title" accessibilityRole="header">
        Today
      </Text>
      <Async query={today}>{(doses) => <Doses doses={doses} />}</Async>

      <PhoneReminders />

      <Async query={medications}>
        {(list) => (
          <>
            <AddReminder medications={list.filter((m) => isCurrent(m, todayText()))} />
            <Medicines medications={list} />
          </>
        )}
      </Async>
    </Screen>
  );
}

function Doses({ doses }: { doses: MedicineReminder[] }) {
  if (doses.length === 0) {
    return (
      <Card>
        <Text tone="textMuted">No doses are planned for today.</Text>
      </Card>
    );
  }
  return (
    <>
      {sortReminders(doses).map((dose) => (
        <Dose key={dose.id} dose={dose} />
      ))}
    </>
  );
}

function Dose({ dose }: { dose: MedicineReminder }) {
  const api = useApi();
  const refresh = useRefresh();
  const notifier = useNotifier();
  const client = useQueryClient();
  const done = async () => {
    // A one-time phone reminder for a dose that has been dealt with should not ring any more.
    const phone = await notifier.list();
    await Promise.all(
      phone
        .filter((item) => item.data.reminderId === dose.id && item.data.repeat === "once")
        .map((item) => notifier.cancel(item.id)),
    );
    await Promise.all([refresh(keys.remindersToday), client.invalidateQueries({ queryKey: PHONE_KEY })]);
  };
  const taken = useMutation({ mutationFn: () => healthApi.markTaken(api, dose.id), onSuccess: done });
  const skip = useMutation({ mutationFn: () => healthApi.skipReminder(api, dose.id), onSuccess: done });
  const label = STATUS_LABEL[dose.status] ?? { label: dose.status.toLowerCase(), tone: "neutral" as const };
  const open = dose.status !== "TAKEN" && dose.status !== "SKIPPED";
  const name = dose.medication ? `${dose.medication.medicine_name} ${dose.medication.dosage}` : "Medicine";

  return (
    <Card accessibilityLabel={`${name}, ${formatTime(dose.reminder_time)}, ${label.label}`}>
      <Text variant="bodyMedium">{name}</Text>
      <Text variant="small" tone="textMuted">{`${formatTime(dose.reminder_time)} · ${dose.frequency}`}</Text>
      {dose.medication?.instructions ? <Text variant="small">{dose.medication.instructions}</Text> : null}
      <Badge label={label.label} tone={label.tone} />
      {taken.isError || skip.isError ? <Alert tone="error">{errorText(taken.error ?? skip.error)}</Alert> : null}
      {open ? (
        <View style={styles.actions}>
          <Button title="I took it" fullWidth={false} onPress={() => taken.mutate()} loading={taken.isPending} />
          <Button
            title="Skip"
            variant="secondary"
            fullWidth={false}
            onPress={() => skip.mutate()}
            loading={skip.isPending}
          />
        </View>
      ) : null}
    </Card>
  );
}

function PhoneReminders() {
  const notifier = useNotifier();
  const client = useQueryClient();
  const list = useQuery({ queryKey: PHONE_KEY, queryFn: () => notifier.list() });
  const cancel = useMutation({
    mutationFn: (id: string) => notifier.cancel(id),
    onSuccess: () => client.invalidateQueries({ queryKey: PHONE_KEY }),
  });
  if (!list.data || list.data.length === 0) return null;
  return (
    <View style={styles.group}>
      <Text variant="title" accessibilityRole="header">
        Ringing on this phone
      </Text>
      {list.data.map((item) => (
        <Card key={item.id}>
          <Text variant="bodyMedium">{item.data.label}</Text>
          <Text variant="small" tone="textMuted">{`${item.data.time} · ${REPEAT_LABEL[item.data.repeat]}`}</Text>
          <Button
            title="Stop this reminder"
            variant="secondary"
            fullWidth={false}
            onPress={() => cancel.mutate(item.id)}
            loading={cancel.isPending && cancel.variables === item.id}
          />
        </Card>
      ))}
    </View>
  );
}

function AddReminder({ medications }: { medications: MedicationSchedule[] }) {
  const api = useApi();
  const refresh = useRefresh();
  const notifier = useNotifier();
  const client = useQueryClient();
  const [medicationId, setMedicationId] = useState<number | null>(null);
  const [time, setTime] = useState("");
  const [repeat, setRepeat] = useState<ReminderRepeat>("once");
  const [errors, setErrors] = useState<ReminderErrors>({});
  const [message, setMessage] = useState<{ tone: "success" | "warning"; text: string } | null>(null);

  const add = useMutation({
    mutationFn: async () => {
      const when = nextOccurrence(time, new Date());
      const medication = medications.find((m) => m.id === medicationId);
      if (!when || !medication) throw new Error("Choose the medicine and the time.");
      const permission = await notifier.ensurePermission();
      const reminder = await healthApi.addReminder(api, {
        medicationId: medication.id,
        reminderTime: when.toISOString(),
        frequency: REPEAT_LABEL[repeat],
      });
      if (permission === "granted") {
        await notifier.schedule({
          when,
          repeat,
          data: {
            medicationId: medication.id,
            reminderId: reminder.id,
            label: `${medication.medicine_name} ${medication.dosage}`,
            time,
            repeat,
          },
        });
      }
      return permission;
    },
    onSuccess: async (permission) => {
      await Promise.all([refresh(keys.remindersToday), client.invalidateQueries({ queryKey: PHONE_KEY })]);
      setMessage(
        permission === "granted"
          ? { tone: "success", text: "Reminder saved. This phone will ring at the chosen time." }
          : {
              tone: "warning",
              text: "Reminder saved, but this phone will not ring: notifications are off for Nora MedLink. Turn them on in the phone's settings.",
            },
      );
      setTime("");
    },
  });

  function submit() {
    const found = validateReminder({ medicationId, time, repeat });
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length === 0) add.mutate();
  }

  return (
    <Card accessibilityLabel="Add a reminder">
      <Text variant="title">Add a reminder</Text>
      {medications.length === 0 ? (
        <Text tone="textMuted">Add a medicine first, then set a reminder for it.</Text>
      ) : (
        <>
          <View style={styles.group}>
            <Text variant="label">Medicine</Text>
            <View style={styles.chips}>
              {medications.map((m) => (
                <Chip
                  key={m.id}
                  label={`${m.medicine_name} ${m.dosage}`}
                  selected={medicationId === m.id}
                  onPress={() => setMedicationId(m.id)}
                />
              ))}
            </View>
            {errors.medicationId ? (
              <Text variant="small" tone="danger" accessibilityRole="alert">
                {errors.medicationId}
              </Text>
            ) : null}
          </View>
          <TimeField label="Time" value={time} onChange={setTime} error={errors.time} />
          <SegmentedControl
            label="How often"
            options={[
              { value: "once", label: "Once" },
              { value: "daily", label: "Every day" },
            ]}
            value={repeat}
            onChange={setRepeat}
          />
          {repeat === "daily" ? (
            <Text variant="small" tone="textMuted">
              A daily reminder rings on this phone until you stop it. Each day&apos;s dose is recorded when you mark it
              as taken.
            </Text>
          ) : null}
          {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          <Button title="Save reminder" onPress={submit} loading={add.isPending} />
        </>
      )}
    </Card>
  );
}

const EMPTY: MedicationForm = { medicineName: "", dosage: "", instructions: "", startDate: "", endDate: "" };

function Medicines({ medications }: { medications: MedicationSchedule[] }) {
  const api = useApi();
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<MedicationForm>({ ...EMPTY, startDate: todayText() });
  const [errors, setErrors] = useState<MedicationErrors>({});

  const add = useMutation({
    mutationFn: () => healthApi.addMedication(api, medicationPayload(form)),
    onSuccess: async () => {
      await refresh(keys.medications);
      setForm({ ...EMPTY, startDate: todayText() });
      setAdding(false);
    },
  });

  function set<K extends keyof MedicationForm>(name: K, value: string) {
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function submit() {
    const found = validateMedication(form);
    setErrors(found);
    if (Object.keys(found).length === 0) add.mutate();
  }

  const today = todayText();
  const current = medications.filter((m) => isCurrent(m, today));
  const past = medications.filter((m) => !isCurrent(m, today));

  return (
    <View style={styles.group}>
      <Text variant="title" accessibilityRole="header">
        My medicines
      </Text>
      {adding ? (
        <Card accessibilityLabel="Add a medicine">
          <Text variant="title">Add a medicine</Text>
          <Input
            label="Medicine name"
            value={form.medicineName}
            onChangeText={(v) => set("medicineName", v)}
            error={errors.medicineName}
            autoCapitalize="words"
          />
          <Input
            label="Dose"
            value={form.dosage}
            onChangeText={(v) => set("dosage", v)}
            error={errors.dosage}
            placeholder="500 mg"
          />
          <Input
            label="Instructions (optional)"
            value={form.instructions}
            onChangeText={(v) => set("instructions", v)}
            multiline
          />
          <DateField
            label="First day"
            value={form.startDate}
            onChange={(v) => set("startDate", v)}
            error={errors.startDate}
            maximumDate={new Date(2100, 0, 1)}
          />
          <DateField
            label="Last day (optional)"
            value={form.endDate}
            onChange={(v) => set("endDate", v)}
            error={errors.endDate}
            maximumDate={new Date(2100, 0, 1)}
          />
          {add.isError ? <Alert tone="error">{errorText(add.error)}</Alert> : null}
          <Button title="Save medicine" onPress={submit} loading={add.isPending} />
          <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button title="Add a medicine" variant="secondary" onPress={() => setAdding(true)} />
      )}
      {current.length === 0 ? (
        <Text tone="textMuted">No current medicines.</Text>
      ) : (
        current.map((m) => <MedicineCard key={m.id} medication={m} />)
      )}
      {past.length > 0 ? (
        <>
          <Text variant="label" tone="textMuted">
            Finished
          </Text>
          {past.map((m) => (
            <MedicineCard key={m.id} medication={m} />
          ))}
        </>
      ) : null}
    </View>
  );
}

function MedicineCard({ medication }: { medication: MedicationSchedule }) {
  return (
    <Card>
      <Text variant="bodyMedium">{`${medication.medicine_name} ${medication.dosage}`}</Text>
      {medication.instructions ? <Text variant="small">{medication.instructions}</Text> : null}
      <Text
        variant="small"
        tone="textMuted"
      >{`From ${formatDay(medication.start_date)}${medication.end_date ? ` to ${formatDay(medication.end_date)}` : ""}`}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
