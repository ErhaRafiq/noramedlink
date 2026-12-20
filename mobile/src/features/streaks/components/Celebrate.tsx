import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { StreakFonts, Streaks, type StreakSide } from "@/constants/theme";
import type { Award } from "../types";
import { Gift } from "./Characters";

export type Celebration = { award: Award; message: string; levelName?: string };
type Step = { kind: "toast" | "reward" | "level"; c: Celebration };

const Ctx = createContext<(c: Celebration) => void>(() => undefined);
export const useCelebrate = () => useContext(Ctx);

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => live && setReduce(v));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const PIECES = Array.from({ length: 40 }, (_, i) => i);

function Confetti({ side }: { side: StreakSide }) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 1300, useNativeDriver: true }).start();
  }, [progress]);
  const colors = [Streaks[side].accent, Streaks[side].accent2, Streaks.flame, Streaks.gold, Streaks.success];
  return (
    <View
      pointerEvents="none"
      style={styles.confetti}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {PIECES.map((i) => {
        const angle = (i / PIECES.length) * Math.PI * 2 + (i % 3) * 0.2;
        const dist = 80 + ((i * 37) % 120);
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              width: 8,
              height: 12,
              borderRadius: 2,
              backgroundColor: colors[i % colors.length],
              opacity: progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
              transform: [
                { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * dist] }) },
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, Math.sin(angle) * dist + 40],
                  }),
                },
                { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${(i * 53) % 360}deg`] }) },
              ],
            }}
          />
        );
      })}
    </View>
  );
}

/** What was just earned: a toast and confetti, then (one at a time) the reward and level-up cards. */
export function CelebrateProvider({ side, children }: { side: StreakSide; children: ReactNode }) {
  const reduce = useReduceMotion();
  const [queue, setQueue] = useState<Step[]>([]);
  const [opened, setOpened] = useState(false);
  const current = queue[0];

  const celebrate = useCallback((c: Celebration) => {
    const steps: Step[] = [{ kind: "toast", c }];
    if (c.award.reward) steps.push({ kind: "reward", c });
    if (c.award.level_up) steps.push({ kind: "level", c });
    setQueue((q) => [...q, ...steps]);
  }, []);
  const next = useCallback(() => {
    setOpened(false);
    setQueue((q) => q.slice(1));
  }, []);

  useEffect(() => {
    if (current?.kind !== "toast") return;
    const t = setTimeout(next, 2200);
    return () => clearTimeout(t);
  }, [current, next]);

  const value = useMemo(() => celebrate, [celebrate]);
  const c = current?.c;
  const colors = Streaks[side];
  return (
    <Ctx.Provider value={value}>
      {children}
      {current?.kind === "toast" && c ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          {c.award.points_awarded > 0 && !reduce ? <Confetti side={side} /> : null}
          <View style={styles.toast} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Text style={styles.toastText}>
              {`✓ ${c.message}${c.award.points_awarded > 0 ? `  +${c.award.points_awarded}` : ""}${c.award.new_badges.length > 0 ? "  · New badge!" : ""}`}
            </Text>
          </View>
        </View>
      ) : null}
      <Modal
        visible={current?.kind === "reward" || current?.kind === "level"}
        transparent
        animationType={reduce ? "none" : "fade"}
        onRequestClose={next}
      >
        <View style={styles.backdrop}>
          {current?.kind === "reward" && c?.award.reward ? (
            <View style={styles.card} accessibilityViewIsModal>
              <Text style={styles.small}>Check-in reward</Text>
              <Gift />
              {opened ? (
                <Text style={[styles.big, { color: colors.accent }]}>
                  {c.award.reward.kind === "freeze" ? "A streak freeze!" : `+${c.award.reward.points} points`}
                </Text>
              ) : (
                <Text style={styles.small}>Tap Open. Every 4th check-in earns a streak freeze.</Text>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={opened ? "Collect" : "Open"}
                style={[styles.button, { backgroundColor: colors.accent }]}
                onPress={() => (opened ? next() : setOpened(true))}
              >
                <Text style={styles.buttonText}>{opened ? "Collect" : "Open"}</Text>
              </Pressable>
              {opened && !reduce ? <Confetti side={side} /> : null}
            </View>
          ) : null}
          {current?.kind === "level" && c ? (
            <View style={styles.card} accessibilityViewIsModal>
              <Text style={styles.small}>Level up!</Text>
              <Text style={[styles.huge, { color: colors.accent }]}>{`Level ${c.award.level.level}`}</Text>
              {c.levelName ? <Text style={styles.name}>{c.levelName}</Text> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Keep going"
                style={[styles.button, { backgroundColor: colors.accent }]}
                onPress={next}
              >
                <Text style={styles.buttonText}>Keep going</Text>
              </Pressable>
              {!reduce ? <Confetti side={side} /> : null}
            </View>
          ) : null}
        </View>
      </Modal>
    </Ctx.Provider>
  );
}

const styles = StyleSheet.create({
  confetti: { position: "absolute", left: "50%", top: "60%", width: 0, height: 0 },
  toastWrap: { position: "absolute", left: 0, right: 0, bottom: 28, alignItems: "center" },
  toast: { backgroundColor: "#3B1F3A", borderRadius: 999, paddingVertical: 10, paddingHorizontal: 18, maxWidth: "92%" },
  toastText: { color: "#FFFFFF", fontFamily: StreakFonts.bold, fontSize: 14 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(20,21,48,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    gap: 10,
    overflow: "hidden",
  },
  small: { color: Streaks.muted, fontFamily: StreakFonts.bold, fontSize: 14, textAlign: "center" },
  big: { fontFamily: StreakFonts.extra, fontSize: 28 },
  huge: { fontFamily: StreakFonts.extra, fontSize: 44 },
  name: { color: Streaks.ink, fontFamily: StreakFonts.extra, fontSize: 18 },
  button: {
    minHeight: 48,
    borderRadius: 14,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  buttonText: { color: "#FFFFFF", fontFamily: StreakFonts.extra, fontSize: 16 },
});
