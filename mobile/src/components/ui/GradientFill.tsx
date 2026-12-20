import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useTheme } from "@/hooks/use-theme";

/** The website's button gradient (light rose on top, the accent below), filling its parent. */
export function GradientFill() {
  const colors = useTheme();
  return (
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" pointerEvents="none">
      <Defs>
        <LinearGradient id="nora-button" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.primaryEnd} />
          <Stop offset="1" stopColor={colors.primary} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#nora-button)" />
    </Svg>
  );
}
