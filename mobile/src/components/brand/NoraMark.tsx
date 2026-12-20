import Svg, { Rect } from "react-native-svg";

import { useTheme } from "@/hooks/use-theme";

/** The logo mark: a white plus on a rounded rose square, as components/ui/NoraLogo.tsx on the website. */
export function NoraMark({ size = 40 }: { size?: number }) {
  const colors = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Rect width="64" height="64" rx="15" fill={colors.primary} />
      <Rect x="24.73" y="11.65" width="14.54" height="40.7" rx="7.27" fill="#FFFFFF" />
      <Rect x="11.65" y="24.73" width="40.7" height="14.54" rx="7.27" fill="#FFFFFF" />
    </Svg>
  );
}
