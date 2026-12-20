import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { StreakFonts, Streaks, type StreakSide } from "@/constants/theme";
import { formatScore } from "../logic";
import type { BadgeInfo, Day, Level } from "../types";
import { Face, Flame } from "./Characters";
import { useReduceMotion } from "./Celebrate";

export function Card({ children, label, accent }: { children: ReactNode; label?: string; accent?: string }) {
  return (
    <View
      accessible={false}
      accessibilityLabel={label}
      style={[styles.card, accent ? { borderColor: accent, borderWidth: 2 } : null]}
    >
      {children}
    </View>
  );
}

/** The score counts from its old value to the new one over 0.9 s (at once with reduce-motion). */
export function ScoreNumber({ value, label }: { value: number; label: string }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(value);
  const [anim] = useState(() => new Animated.Value(value));
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const id = anim.addListener(({ value: v }) => setShown(Math.round(v)));
    return () => anim.removeListener(id);
  }, [anim]);
  useEffect(() => {
    if (reduce) {
      anim.setValue(value);
      return;
    }
    Animated.timing(anim, { toValue: value, duration: 900, useNativeDriver: false }).start();
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.12, duration: 180, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [value, reduce, anim, scale]);
  return (
    <Animated.Text accessibilityLabel={label} style={[styles.big, { transform: [{ scale }] }]}>
      {formatScore(shown)}
    </Animated.Text>
  );
}

export function ScoreCard({
  side,
  title,
  score,
  level,
  levelLabel,
  nextLabel,
  label,
}: {
  side: StreakSide;
  title: string;
  score: number;
  level: Level;
  levelLabel: string;
  nextLabel: string | null;
  label: string;
}) {
  const c = Streaks[side];
  return (
    <View accessible accessibilityLabel={label} style={[styles.card, styles.score, { backgroundColor: c.accent }]}>
      <Text style={styles.scoreTitle}>{title}</Text>
      <ScoreNumber value={score} label={label} />
      <Text style={styles.scoreLevel}>{levelLabel}</Text>
      <View
        style={styles.bar}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(level.progress * 100) }}
      >
        <View style={[styles.barFill, { width: `${Math.round(level.progress * 100)}%` }]} />
      </View>
      <Text style={styles.scoreNext}>
        {level.to_next === null
          ? "Top level reached"
          : `${formatScore(level.to_next)} to ${nextLabel ?? "the next level"}`}
      </Text>
    </View>
  );
}

export function StreakChip({
  side,
  value,
  unit,
  label,
}: {
  side: StreakSide;
  value: number;
  unit?: string;
  label: string;
}) {
  const doctor = side === "doctor";
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.chip, doctor && { backgroundColor: Streaks.doctor.tint, borderColor: "#FBD3E5" }]}
    >
      <Flame size={22} />
      <Text
        style={[styles.chipText, doctor && { color: Streaks.doctor.dark }]}
      >{`${value}${unit ? ` ${unit}` : ""}`}</Text>
    </View>
  );
}

export function WeekStrip({ side, days, title }: { side: StreakSide; days: Day[]; title: string }) {
  const c = Streaks[side];
  return (
    <Card label={title}>
      <Text style={styles.h2} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.week}>
        {days.map((d) => (
          <View
            key={d.date}
            accessible
            accessibilityLabel={`${d.label}${d.kept ? ", kept" : d.today ? ", today" : ""}`}
            style={[
              styles.day,
              d.kept && { backgroundColor: Streaks.flame, borderColor: Streaks.flame },
              d.today && { borderColor: c.accent, borderWidth: 2 },
            ]}
          >
            <Text style={[styles.dayLabel, d.kept && { color: "#FFFFFF" }]}>{d.label.slice(0, 3)}</Text>
            <Text style={[styles.dayLabel, d.kept && { color: "#FFFFFF" }]}>{d.kept ? "✓" : d.today ? "•" : " "}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

const BADGE_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  first_visit: "sunny-outline",
  three_in_row: "flame-outline",
  early_bird: "partly-sunny-outline",
  five_streak: "trophy-outline",
  on_time_pro: "alarm-outline",
  perfect_day: "ribbon-outline",
  week_streak: "flame-outline",
  hundred_patients: "trophy-outline",
};

export function BadgesRow({ side, badges }: { side: StreakSide; badges: BadgeInfo[] }) {
  const c = Streaks[side];
  return (
    <Card label="Badges">
      <Text style={styles.h2} accessibilityRole="header">
        Badges
      </Text>
      <View style={styles.badges}>
        {badges.map((b) => (
          <View
            key={b.id}
            style={styles.badgeCell}
            accessible
            accessibilityLabel={`${b.name}, ${b.earned ? "earned" : "locked"}`}
          >
            <View style={[styles.badge, { backgroundColor: b.earned ? c.accent : "#E7E8F0" }]}>
              <Ionicons name={BADGE_ICONS[b.id] ?? "star-outline"} size={24} color={b.earned ? "#FFFFFF" : "#A3A6BD"} />
            </View>
            <Text style={styles.badgeName}>{b.name}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function Leaderboard({
  side,
  rows,
  title,
}: {
  side: StreakSide;
  rows: { rank: number; name: string; streak: number; points: number; is_me: boolean }[];
  title: string;
}) {
  const c = Streaks[side];
  return (
    <Card label={title}>
      <Text style={styles.h2} accessibilityRole="header">
        {title}
      </Text>
      {rows.map((r) => (
        <View
          key={`${r.rank}-${r.name}`}
          accessible
          accessibilityLabel={`${r.rank}. ${r.name}${r.is_me ? ", you" : ""}, ${r.streak} day streak, ${r.points} points this week`}
          style={[styles.boardRow, r.is_me && { backgroundColor: c.tint }]}
        >
          <Text style={styles.rank}>{r.rank === 1 ? "👑" : r.rank}</Text>
          <Face id={r.rank * 7 + r.name.length} size={34} coat />
          <Text style={styles.boardName} numberOfLines={1}>{`${r.name}${r.is_me ? " (you)" : ""}`}</Text>
          <Text style={styles.boardStreak}>{`🔥 ${r.streak}`}</Text>
          <Text style={styles.boardPts}>{formatScore(r.points)}</Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, borderWidth: 1, borderColor: "#ECEEF5", padding: 16, gap: 8 },
  score: { borderWidth: 0, gap: 2 },
  scoreTitle: { color: "#FFFFFF", fontFamily: StreakFonts.semibold, fontSize: 14, opacity: 0.9 },
  big: { color: "#FFFFFF", fontFamily: StreakFonts.extra, fontSize: 38, lineHeight: 44 },
  scoreLevel: { color: "#FFFFFF", fontFamily: StreakFonts.bold, fontSize: 14 },
  bar: { height: 6, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden", marginTop: 8 },
  barFill: { height: 6, borderRadius: 6, backgroundColor: "#FFFFFF" },
  scoreNext: { color: "#FFFFFF", fontFamily: StreakFonts.semibold, fontSize: 12, marginTop: 4 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: Streaks.flameTint,
    borderColor: "#FFE0BF",
    borderWidth: 1,
    borderRadius: 999,
    minHeight: 36,
    paddingHorizontal: 12,
  },
  chipText: { color: "#9A4A00", fontFamily: StreakFonts.extra, fontSize: 15 },
  h2: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 14 },
  week: { flexDirection: "row", gap: 6 },
  day: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#ECEEF5",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  dayLabel: { color: Streaks.muted, fontFamily: StreakFonts.bold, fontSize: 12 },
  badges: { flexDirection: "row", justifyContent: "space-between" },
  badgeCell: { flex: 1, alignItems: "center", gap: 4 },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  badgeName: { color: Streaks.ink, fontFamily: StreakFonts.bold, fontSize: 12, textAlign: "center" },
  boardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 52,
    borderRadius: 14,
    paddingHorizontal: 8,
  },
  rank: { width: 26, fontFamily: StreakFonts.extra, fontSize: 14, color: Streaks.ink, textAlign: "center" },
  boardName: { flex: 1, color: Streaks.ink, fontFamily: StreakFonts.bold, fontSize: 14 },
  boardStreak: { color: "#9A4A00", fontFamily: StreakFonts.bold, fontSize: 12 },
  boardPts: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 14, minWidth: 40, textAlign: "right" },
});
