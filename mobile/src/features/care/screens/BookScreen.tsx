import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Switch, View } from "react-native";

import { Async } from "@/components/Async";
import { Alert, Button, Card, Chip, Input, Screen, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { careApi } from "../api";
import { SlotPicker } from "../components/SlotPicker";
import { feeText, formatMoney, modeLabel, paymentLine } from "../logic";
import { careKeys, useDoctor } from "../queries";
import { clinicDayLong, clinicTime } from "../time";
import type { Appointment, Doctor } from "../types";

export function BookScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useDoctor(Number(id));
  return (
    <Screen edges={["left", "right"]}>
      <Async query={query}>{(doctor) => <Booking doctor={doctor} />}</Async>
    </Screen>
  );
}

function Booking({ doctor }: { doctor: Doctor }) {
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const colors = useTheme();
  const modes = doctor.consultation_modes as string[];
  const [mode, setMode] = useState(modes[0] ?? "");
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [share, setShare] = useState(false);
  const [code, setCode] = useState("");
  const [booked, setBooked] = useState<{ appointment: Appointment; shared: boolean } | null>(null);

  const book = useMutation({
    mutationFn: () =>
      careApi.book(api, {
        doctor_id: doctor.id,
        date: slot!,
        mode,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(share && code.trim() ? { patient_access_otp: code.trim() } : {}),
      }),
    onSuccess: async (result) => {
      setBooked({ appointment: result.appointment, shared: result.dashboard_access_granted });
      await Promise.all([
        client.invalidateQueries({ queryKey: careKeys.appointments }),
        client.invalidateQueries({ queryKey: careKeys.slots(doctor.id) }),
        client.invalidateQueries({ queryKey: ["care", "doctors"] }),
      ]);
    },
    onError: () => client.invalidateQueries({ queryKey: careKeys.slots(doctor.id) }), // the time may have been taken: show the current ones
  });

  if (booked) {
    const { appointment } = booked;
    const pay = paymentLine(appointment);
    return (
      <>
        <Alert tone="success" title="Appointment booked">
          {`${doctor.name}, ${clinicDayLong(appointment.date)} at ${clinicTime(appointment.date)} (PKT), ${modeLabel(appointment.mode).toLowerCase()}.`}
        </Alert>
        {booked.shared ? (
          <Alert tone="info">
            Your record was shared with the doctor for this consultation. The access ends when the consultation does.
          </Alert>
        ) : null}
        {appointment.mode === "online" ? (
          <Text variant="small" tone="textMuted">
            The doctor adds the meeting link before the visit. The Join button appears 15 minutes before the start.
          </Text>
        ) : null}
        {pay.kind === "pay" ? (
          <Button
            title={pay.text}
            onPress={() =>
              router.replace({
                pathname: "/doctors/payments/pay",
                params: { appointmentId: String(appointment.id), amount: String(pay.amount), doctor: doctor.name },
              })
            }
          />
        ) : null}
        <Button
          title="My appointments"
          variant="secondary"
          onPress={() => router.replace("/doctors/my-appointments")}
        />
      </>
    );
  }

  const ready = slot !== null && mode !== "" && (!share || code.trim().length > 0);

  return (
    <>
      <Card>
        <Text variant="title">{doctor.name}</Text>
        <Text variant="small" tone="textMuted">{`${doctor.specialty} · ${feeText(doctor.consultation_fee)}`}</Text>
      </Card>

      <Card>
        <Text variant="title">1. Type of visit</Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Type of visit">
          {modes.map((m) => (
            <Chip key={m} label={modeLabel(m)} selected={mode === m} onPress={() => setMode(m)} />
          ))}
        </View>
        {mode === "online" ? (
          <Text variant="small" tone="textMuted">
            The doctor sends a meeting link before the visit.
          </Text>
        ) : null}
      </Card>

      <Card>
        <Text variant="title">2. Day and time</Text>
        <SlotPicker
          doctorId={doctor.id}
          day={day}
          onDay={(d) => (setDay(d), setSlot(null))}
          selected={slot}
          onSelect={setSlot}
        />
      </Card>

      <Card>
        <Text variant="title">3. Details (optional)</Text>
        <Input
          label="Reason for the visit"
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={1000}
          helper="The doctor sees this. Keep it short."
        />
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text variant="label">Share my health record with this doctor</Text>
            <Text variant="small" tone="textMuted">
              Optional. Enter the one-time code from your patient code; access ends when the consultation does.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Share my health record with this doctor"
            value={share}
            onValueChange={setShare}
            trackColor={{ true: colors.primary }}
          />
        </View>
        {share ? (
          <Input
            label="One-time code"
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ""))}
            keyboardType="number-pad"
            maxLength={12}
            autoComplete="off"
          />
        ) : null}
      </Card>

      {slot ? (
        <Card accessibilityLabel="Your booking">
          <Text variant="label">Your booking</Text>
          <Text>{`${clinicDayLong(slot)}, ${clinicTime(slot)} (PKT)`}</Text>
          <Text
            variant="small"
            tone="textMuted"
          >{`${modeLabel(mode)} · ${doctor.consultation_fee ? formatMoney(doctor.consultation_fee) : "fee not set"}`}</Text>
        </Card>
      ) : null}

      {book.isError ? (
        <Alert tone="error">{errorText(book.error, "The appointment could not be booked. Try again.")}</Alert>
      ) : null}
      <Button title="Confirm booking" onPress={() => book.mutate()} loading={book.isPending} disabled={!ready} />
      {!slot ? (
        <Text variant="small" tone="textMuted">
          Choose a time to continue.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
  grow: { flex: 1, gap: 2 },
});
