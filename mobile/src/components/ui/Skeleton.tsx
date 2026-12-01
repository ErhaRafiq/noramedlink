import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, type DimensionValue, type ViewStyle } from "react-native";

import { Radius } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/** A grey block that stands in for content that is loading. It pulses gently, and stays still if the phone asks for less motion. */
export function Skeleton({
  width = "100%",
  height = 16,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  style?: ViewStyle;
}) {
  const colors = useTheme();
  const [opacity] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!live || reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.5, duration: 800, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
        ]),
      );
      loop.start();
    });
    return () => {
      live = false;
      loop?.stop();
    };
  }, [opacity]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[styles.block, { width, height, opacity, backgroundColor: colors.border }, style]}
    />
  );
}

const styles = StyleSheet.create({ block: { borderRadius: Radius.control } });
