import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Alert, Button, Card, EmptyState, Screen, ScreenHeader, Skeleton, Text } from "@/components/ui";
import { Spacing } from "@/constants/theme";
import { DoctorClinicPanel } from "@/features/streaks/components/DoctorClinicPanel";
import { BellIcon } from "@/features/notifications/BellIcon";
import { DoctorReviewNotice, EmailVerifyNotice } from "@/features/auth/AccountNotices";
import { usePullRefresh } from "@/hooks/use-pull-refresh";
import { errorText } from "@/lib/errors-text";
import { AppointmentRow } from "../components/AppointmentRow";
import { splitAppointments } from "../logic";
import { useOverview } from "../queries";

/** The doctor's home: the numbers, then upcoming appointments, then earlier ones (the 30 most recent). */
export function TodayScreen() {
  const router = useRouter();
  const overview = useOverview();
  const pull = usePullRefresh(() => overview.refetch());
  const data = overview.data;
  const { upcoming, earlier } = splitAppointments(data?.appointments ?? []);

  return (
    <Screen sensitive refresh={pull}>
      <ScreenHeader
        title={data ? `Welcome, ${data.doctor.name}` : "Today"}
        subtitle="Your clinic today."
        trailing={<BellIcon />}
      />
      <EmailVerifyNotice />
      <DoctorReviewNotice />
      <DoctorClinicPanel />

      {overview.isPending ? (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading your appointments" style={styles.group}>
          <Skeleton height={80} />
          <Skeleton height={140} />
        </View>
      ) : overview.isError && !data ? (
        <View style={styles.group}>
          <Alert tone="error">{errorText(overview.error, "Your appointments could not be loaded.")}</Alert>
          <Button title="Try again" variant="secondary" fullWidth={false} onPress={() => overview.refetch()} />
        </View>
      ) : data ? (
        <>
          <Card accessibilityLabel="Your numbers">
            <Text variant="label">Your numbers</Text>
            <Text>{`${upcoming.length} upcoming appointment${upcoming.length === 1 ? "" : "s"}`}</Text>
            <Text>{`${data.stats.patients} patient${data.stats.patients === 1 ? "" : "s"} with open access`}</Text>
            <Button
              title="Open a patient's record"
              variant="secondary"
              fullWidth={false}
              onPress={() => router.push("/patients")}
            />
          </Card>

          <View style={styles.group}>
            <Text variant="title">Upcoming</Text>
            {upcoming.length === 0 ? (
              <EmptyState
                icon="calendar-outline"
                title="No upcoming appointments"
                description="Booked appointments appear here."
              />
            ) : (
              upcoming.map((a) => <AppointmentRow key={a.id} appointment={a} />)
            )}
          </View>
          {earlier.length > 0 ? (
            <View style={styles.group}>
              <Text variant="title">Earlier</Text>
              {earlier.map((a) => (
                <AppointmentRow key={a.id} appointment={a} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ group: { gap: Spacing.sm } });
