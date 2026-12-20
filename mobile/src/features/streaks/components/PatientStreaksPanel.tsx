import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Alert } from "@/components/ui";
import { StreakFonts, Streaks } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { awardMessage, countdown } from "../logic";
import { useAward, usePatientStreaks } from "../queries";
import { Pill } from "./Characters";
import { CelebrateProvider, useCelebrate } from "./Celebrate";
import { BadgesRow, Card, ScoreCard, StreakChip, WeekStrip } from "./Parts";

const c = Streaks.patient;

/** The visit streak and care score, shown above the appointment list. Booking and cancelling are unchanged below it. */
export function PatientStreaksPanel() {
  return (
    <CelebrateProvider side="patient">
      <Panel />
    </CelebrateProvider>
  );
}

function Panel() {
  const query = usePatientStreaks();
  const celebrate = useCelebrate();
  const data = query.data;
  const checkIn = useAward("checkIn", "patient", (award) =>
    celebrate({
      award,
      message: awardMessage(
        "checkIn",
        data && data.available && data.next_visit ? data.next_visit.doctor_name : "your doctor",
      ),
    }),
  );
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 30), 30_000);
    return () => clearInterval(id);
  }, []);

  if (query.isPending) return null; // the list below has its own loading state
  if (query.isError || !data || !data.available) {
    return query.isError ? (
      <Alert tone="info">{errorText(query.error, "Your visit streak could not be loaded.")}</Alert>
    ) : null;
  }
  const visit = data.next_visit;
  const left = visit ? countdown(visit.seconds_until - tick) : null;
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Visit streak
        </Text>
        <StreakChip side="patient" value={data.streak.current} label={`Visit streak ${data.streak.current}`} />
      </View>
      <ScoreCard
        side="patient"
        title="Care score"
        score={data.score}
        level={data.level}
        levelLabel={`Level ${data.level.level}`}
        nextLabel={`Level ${data.level.level + 1}`}
        label={`Care score ${data.score.toLocaleString("en-US")}, level ${data.level.level}`}
      />
      <WeekStrip side="patient" days={data.week} title="This week" />
      {visit ? (
        <Card label="Next visit">
          <View style={styles.pill}>
            <Pill size={64} />
          </View>
          <Text style={styles.small}>Next visit</Text>
          <Text style={styles.h1}>{visit.doctor_name}</Text>
          <Text
            style={styles.small}
          >{`${new Date(visit.date).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}${visit.reason ? ` · ${visit.reason}` : ""}`}</Text>
          {!visit.checked_in && left ? (
            <View style={styles.tiles}>
              <Tile big={String(left.hours)} small="hours" />
              <Tile big={String(left.minutes)} small="mins" />
              <Tile big={`🔥 ${data.streak.current + 1}`} small="if kept" />
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              visit.checked_in ? "Checked in, see you next time" : `Check in, plus ${visit.points} points`
            }
            accessibilityState={{ disabled: !visit.can_check_in || checkIn.isPending }}
            disabled={!visit.can_check_in || checkIn.isPending}
            onPress={() => checkIn.mutate(visit.id)}
            style={[styles.button, { backgroundColor: visit.can_check_in ? Streaks.success : "#E7E8F0" }]}
          >
            <Text style={[styles.buttonText, !visit.can_check_in && { color: "#7B7F99" }]}>
              {visit.checked_in
                ? "Checked in, see you next time"
                : checkIn.isPending
                  ? "Checking in..."
                  : `Check in · +${visit.points}`}
            </Text>
          </Pressable>
          {!visit.checked_in && !visit.can_check_in ? (
            <Text
              style={styles.hint}
            >{`Check-in opens at ${new Date(visit.check_in_opens).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} (30 minutes before) and closes 15 minutes after the time.${visit.morning ? " Morning visits earn double." : ""}`}</Text>
          ) : null}
          {checkIn.isError ? (
            <Alert tone="error">{errorText(checkIn.error, "We could not check you in. Try again.")}</Alert>
          ) : null}
        </Card>
      ) : null}
      <BadgesRow side="patient" badges={data.badges} />
      <Text style={styles.hint}>
        Points are only ever added. A missed visit resets the streak unless you have a streak freeze. Scores never
        change your care.
      </Text>
    </View>
  );
}

function Tile({ big, small }: { big: string; small: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${big} ${small}`}>
      <Text style={styles.tileBig}>{big}</Text>
      <Text style={styles.tileSmall}>{small}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 22 },
  pill: { position: "absolute", right: 8, top: 8 },
  small: { color: Streaks.muted, fontFamily: StreakFonts.semibold, fontSize: 14 },
  h1: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 18, paddingRight: 70 },
  tiles: { flexDirection: "row", gap: 8, marginTop: 4 },
  tile: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  tileBig: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 18 },
  tileSmall: { color: Streaks.muted, fontFamily: StreakFonts.bold, fontSize: 12 },
  button: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
    paddingHorizontal: 12,
  },
  buttonText: { color: "#FFFFFF", fontFamily: StreakFonts.extra, fontSize: 16 },
  hint: { color: Streaks.muted, fontFamily: StreakFonts.medium, fontSize: 12 },
});
