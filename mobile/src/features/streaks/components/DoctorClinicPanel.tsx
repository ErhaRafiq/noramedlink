import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { Alert } from "@/components/ui";
import { StreakFonts, Streaks } from "@/constants/theme";
import { errorText } from "@/lib/errors-text";
import { awardMessage, timer } from "../logic";
import { useAward, useDoctorStreaks, useLeaderboardSetting } from "../queries";
import type { QueueItem } from "../types";
import { Face } from "./Characters";
import { CelebrateProvider, useCelebrate } from "./Celebrate";
import { BadgesRow, Card, Leaderboard, ScoreCard, StreakChip, WeekStrip } from "./Parts";

const c = Streaks.doctor;

/** Today's clinic: the score, the queue with Start and Complete, badges and an opt-in leaderboard. Medical content never appears here. */
export function DoctorClinicPanel() {
  return (
    <CelebrateProvider side="doctor">
      <Panel />
    </CelebrateProvider>
  );
}

function Panel() {
  const query = useDoctorStreaks();
  const celebrate = useCelebrate();
  const data = query.data && query.data.available ? query.data : null;
  const levelName = data?.next_level_name ?? undefined;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const nameOf = (id: number) => data?.queue.find((q) => q.id === id)?.patient_first_name ?? "the patient";
  const start = useAward("start", "doctor", (award, id) =>
    celebrate({ award, message: awardMessage("start", nameOf(id), award.on_time) }),
  );
  const complete = useAward("complete", "doctor", (award, id) =>
    celebrate({
      award,
      message: awardMessage("complete", nameOf(id)),
      levelName: award.level_up ? (data?.level_names?.[award.level.level - 1] ?? levelName) : undefined,
    }),
  );
  const board = useLeaderboardSetting();

  if (query.isPending) return null;
  if (query.isError) return <Alert tone="info">{errorText(query.error, "Today's clinic could not be loaded.")}</Alert>;
  if (!data) return null;
  const pct = data.day.total > 0 ? Math.round((data.day.seen / data.day.total) * 100) : 0;
  const busy = start.isPending || complete.isPending;
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Today&apos;s clinic
        </Text>
        <StreakChip
          side="doctor"
          value={data.clinic_streak.current}
          unit="days"
          label={`Clinic streak ${data.clinic_streak.current} days`}
        />
      </View>
      <ScoreCard
        side="doctor"
        title="Clinic score"
        score={data.score}
        level={data.level}
        levelLabel={`${data.level.name} · Level ${data.level.level}`}
        nextLabel={data.next_level_name}
        label={`Clinic score ${data.score.toLocaleString("en-US")}, ${data.level.name}`}
      />
      <Card label="Today's progress" accent={c.accent}>
        <Text
          style={styles.h2}
          accessibilityRole="header"
        >{`Today: ${data.day.seen} of ${data.day.total} patients seen`}</Text>
        <View style={styles.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: pct }}>
          <View style={[styles.barFill, { width: `${pct}%` }]} />
        </View>
        <Text style={styles.hint}>
          {data.day.total === 0
            ? "No visits booked today."
            : data.day.to_go === 0
              ? "Full day done."
              : `${data.day.to_go} to go. Finish every booked visit for the full-day bonus.`}
        </Text>
      </Card>
      <Card label="Queue">
        <Text style={styles.h2} accessibilityRole="header">
          Queue
        </Text>
        {data.queue.length === 0 ? <Text style={styles.hint}>Nobody is booked for today.</Text> : null}
        {data.queue.map((q) => (
          <QueueRow
            key={q.id}
            q={q}
            now={now}
            busy={busy}
            onStart={() => start.mutate(q.id)}
            onComplete={() => complete.mutate(q.id)}
          />
        ))}
        {start.isError ? <Alert tone="error">{errorText(start.error, "The visit could not be started.")}</Alert> : null}
        {complete.isError ? (
          <Alert tone="error">{errorText(complete.error, "The visit could not be completed.")}</Alert>
        ) : null}
      </Card>
      <WeekStrip side="doctor" days={data.week} title="This week" />
      <BadgesRow side="doctor" badges={data.badges} />
      <Card label="Leaderboard">
        <View style={styles.switchRow}>
          <Text style={[styles.h2, { flex: 1 }]}>Show me on the leaderboard</Text>
          <Switch
            accessibilityLabel="Show me on the leaderboard"
            value={data.leaderboard.opted_in}
            disabled={board.isPending}
            onValueChange={(v) => board.mutate(v)}
            trackColor={{ true: c.accent }}
          />
        </View>
        <Text style={styles.hint}>
          Others see only &quot;Dr. FirstName&quot;, your streak and this week&apos;s points. Off by default.
        </Text>
        {board.isError ? <Alert tone="error">{errorText(board.error, "The setting could not be saved.")}</Alert> : null}
      </Card>
      {data.leaderboard.opted_in && data.leaderboard.rows.length > 0 ? (
        <Leaderboard side="doctor" rows={data.leaderboard.rows} title="This week" />
      ) : null}
    </View>
  );
}

function QueueRow({
  q,
  now,
  busy,
  onStart,
  onComplete,
}: {
  q: QueueItem;
  now: number;
  busy: boolean;
  onStart: () => void;
  onComplete: () => void;
}) {
  const time = new Date(q.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return (
    <View style={[styles.row, q.state === "in_progress" && { borderColor: c.accent, borderWidth: 2 }]}>
      <Face id={q.patient_id} size={40} />
      <View style={styles.rowText}>
        <Text style={styles.name}>{q.patient_first_name}</Text>
        <Text style={styles.hint}>{`${time}${q.reason ? ` · ${q.reason}` : ""}`}</Text>
      </View>
      {q.state === "waiting" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Start visit with ${q.patient_first_name}${q.start_points ? `, plus ${q.start_points} points` : ""}`}
          disabled={!q.can_start || busy}
          onPress={onStart}
          style={[styles.btn, { backgroundColor: q.can_start ? c.accent : "#E7E8F0" }]}
        >
          <Text style={[styles.btnText, !q.can_start && { color: "#7B7F99" }]}>
            {q.can_start ? `Start +${q.start_points}` : "Not yet"}
          </Text>
        </Pressable>
      ) : q.state === "in_progress" ? (
        <View style={styles.right}>
          <Text style={styles.timer}>{q.started_at ? timer(q.started_at, now) : ""}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Complete visit with ${q.patient_first_name}, plus 40 points`}
            disabled={busy}
            onPress={onComplete}
            style={[styles.btn, { backgroundColor: Streaks.success }]}
          >
            <Text style={styles.btnText}>Complete +40</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.done}>{q.state === "done" ? "Done ✓" : "No-show"}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 22 },
  h2: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 14 },
  hint: { color: Streaks.muted, fontFamily: StreakFonts.medium, fontSize: 12 },
  bar: { height: 8, borderRadius: 8, backgroundColor: c.tint, overflow: "hidden" },
  barFill: { height: 8, borderRadius: 8, backgroundColor: c.accent },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    padding: 10,
    minHeight: 64,
  },
  rowText: { flex: 1, minWidth: 0 },
  name: { color: Streaks.ink, fontFamily: StreakFonts.bold, fontSize: 15 },
  btn: {
    minHeight: 44,
    minWidth: 88,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  btnText: { color: "#FFFFFF", fontFamily: StreakFonts.extra, fontSize: 13 },
  right: { alignItems: "flex-end", gap: 4 },
  timer: { color: c.dark, fontFamily: StreakFonts.extra, fontSize: 14 },
  done: { color: Streaks.success, fontFamily: StreakFonts.extra, fontSize: 13 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
});
