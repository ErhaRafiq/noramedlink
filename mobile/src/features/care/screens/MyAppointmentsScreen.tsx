import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert as NativeAlert, StyleSheet, View } from "react-native";

import { Alert, Badge, Button, Card, EmptyState, Screen, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { openWebUrl } from "@/lib/safe-url";
import { useShowMore } from "@/hooks/use-show-more";
import { errorText } from "@/lib/errors-text";
import { useApi } from "@/session/session";
import { careApi } from "../api";
import {
  canRate,
  groupAppointments,
  isUpcoming,
  JOIN_TEXT,
  joinState,
  modeLabel,
  paymentLine,
  statusLabel,
} from "../logic";
import { PatientStreaksPanel } from "@/features/streaks/components/PatientStreaksPanel";
import { careKeys, useAllAppointments } from "../queries";
import { clinicDay, clinicTime } from "../time";
import type { Appointment } from "../types";

export function MyAppointmentsScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const list = useAllAppointments();
  const [refreshing, setRefreshing] = useState(false);
  const items = list.items;
  const { upcoming, past } = groupAppointments(items);
  const earlier = useShowMore(past.length, "earlier");

  async function refresh() {
    setRefreshing(true);
    await client.invalidateQueries({ queryKey: careKeys.appointments });
    setRefreshing(false);
  }

  return (
    <Screen edges={["left", "right"]} refresh={{ refreshing, onRefresh: refresh }}>
      <PatientStreaksPanel />
      {list.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading appointments" style={styles.group}>
          <Skeleton height={110} />
          <Skeleton height={110} />
        </View>
      ) : list.isError && items.length === 0 ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(list.error, "Your appointments could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => list.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="calendar-outline"
          title="No appointments yet"
          description="Find a doctor and book a time. It will appear here."
          action={{ title: "Find a doctor", onPress: () => router.replace("/doctors") }}
        />
      ) : (
        <>
          <Section title="Upcoming" empty="No upcoming appointments." items={upcoming} />
          <Section title="Earlier" empty="" items={past.slice(0, earlier.count)} />
          {earlier.hasMore ? (
            <Button
              title={`Show earlier appointments (${earlier.remaining} more)`}
              variant="secondary"
              onPress={earlier.showMore}
            />
          ) : null}
          {list.hasNextPage ? (
            <Button
              title="Show more"
              variant="secondary"
              onPress={() => list.fetchNextPage()}
              loading={list.isFetchingNextPage}
            />
          ) : null}
        </>
      )}
    </Screen>
  );
}

function Section({ title, empty, items }: { title: string; empty: string; items: Appointment[] }) {
  if (items.length === 0 && !empty) return null;
  return (
    <View style={styles.group}>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      {items.length === 0 ? (
        <Text tone="textMuted">{empty}</Text>
      ) : (
        items.map((appointment) => <AppointmentCard key={appointment.id} appointment={appointment} />)
      )}
    </View>
  );
}

function AppointmentCard({ appointment }: { appointment: Appointment }) {
  const api = useApi();
  const router = useRouter();
  const client = useQueryClient();
  const status = statusLabel(appointment.status);
  const upcoming = isUpcoming(appointment);
  const pay = paymentLine(appointment);
  const join = joinState(appointment);
  const [joinProblem, setJoinProblem] = useState<string | null>(null);

  const cancel = useMutation({
    mutationFn: () => careApi.cancel(api, appointment.id),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: careKeys.appointments }),
        client.invalidateQueries({ queryKey: ["care", "payments"] }),
        client.invalidateQueries({ queryKey: ["care", "slots"] }),
      ]);
    },
  });

  function confirmCancel() {
    NativeAlert.alert(
      "Cancel this appointment?",
      `${appointment.doctor_name}, ${clinicDay(appointment.date)} at ${clinicTime(appointment.date)}. The time opens up for other patients.`,
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel appointment", style: "destructive", onPress: () => cancel.mutate() },
      ],
    );
  }

  async function openLink() {
    setJoinProblem(null);
    try {
      if (!(await openWebUrl(appointment.meeting_url))) throw new Error("not a web link");
    } catch {
      setJoinProblem("The meeting link could not be opened. Ask the doctor for another one.");
    }
  }

  return (
    <Card
      accessibilityLabel={`${appointment.doctor_name}, ${clinicDay(appointment.date)} at ${clinicTime(appointment.date)}, ${status.label}`}
    >
      <Text variant="bodyMedium">{appointment.doctor_name}</Text>
      <Text
        variant="small"
        tone="textMuted"
      >{`${clinicDay(appointment.date)}, ${clinicTime(appointment.date)} (PKT) · ${appointment.duration_minutes} min · ${modeLabel(appointment.mode)}`}</Text>
      <View style={styles.badges}>
        <Badge label={status.label} tone={status.tone} />
      </View>
      {appointment.reason ? <Text variant="small">{appointment.reason}</Text> : null}
      {pay.kind === "paid" || pay.kind === "nofee" ? (
        <Text variant="small" tone={pay.kind === "paid" ? "success" : "textMuted"}>
          {pay.text}
        </Text>
      ) : null}

      {join === "open" ? <Button title="Join the online visit" onPress={openLink} /> : null}
      {join === "later" || join === "no-link" ? (
        <Text variant="small" tone="textMuted">
          {JOIN_TEXT[join]}
        </Text>
      ) : null}
      {joinProblem ? <Alert tone="error">{joinProblem}</Alert> : null}
      {cancel.isError ? (
        <Alert tone="error">{errorText(cancel.error, "The appointment could not be cancelled.")}</Alert>
      ) : null}

      {pay.kind === "pay" ? (
        <Button
          title={pay.text}
          variant={upcoming ? "secondary" : "primary"}
          onPress={() =>
            router.push({
              pathname: "/doctors/payments/pay",
              params: {
                appointmentId: String(appointment.id),
                amount: String(pay.amount),
                doctor: appointment.doctor_name,
              },
            })
          }
        />
      ) : null}
      {upcoming ? (
        <View style={styles.actions}>
          <Button
            title="Reschedule"
            variant="secondary"
            fullWidth={false}
            onPress={() =>
              router.push({
                pathname: "/doctors/my-appointments/[id]/move",
                params: {
                  id: String(appointment.id),
                  doctorId: String(appointment.doctor_id ?? ""),
                  doctor: appointment.doctor_name,
                  date: appointment.date,
                },
              })
            }
          />
          <Button
            title="Cancel"
            variant="danger"
            fullWidth={false}
            onPress={confirmCancel}
            loading={cancel.isPending}
          />
        </View>
      ) : null}
      {canRate(appointment) ? (
        <Button
          title="Rate this visit"
          variant="secondary"
          onPress={() =>
            router.push({
              pathname: "/doctors/my-appointments/[id]/rate",
              params: { id: String(appointment.id), doctor: appointment.doctor_name },
            })
          }
        />
      ) : null}
      {appointment.status.toUpperCase() === "COMPLETED" && appointment.reviewed ? (
        <Text variant="small" tone="textMuted">
          Thanks for rating this visit.
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: Spacing.sm },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
