import { Text as RNText, type TextProps } from "react-native";

import { FontSize, Fonts, type ColorName } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useTextScale } from "@/lib/text-scale";

export type TextVariant = "heading" | "title" | "body" | "bodyMedium" | "small" | "caption" | "label";

const VARIANTS: Record<TextVariant, { fontFamily: string; fontSize: number; lineHeight: number }> = {
  heading: { fontFamily: Fonts.heading, fontSize: FontSize.heading, lineHeight: 34 },
  title: { fontFamily: Fonts.heading, fontSize: FontSize.title, lineHeight: 26 },
  body: { fontFamily: Fonts.regular, fontSize: FontSize.body, lineHeight: 24 },
  bodyMedium: { fontFamily: Fonts.medium, fontSize: FontSize.body, lineHeight: 24 },
  small: { fontFamily: Fonts.regular, fontSize: FontSize.small, lineHeight: 20 },
  label: { fontFamily: Fonts.medium, fontSize: FontSize.small, lineHeight: 20 },
  caption: { fontFamily: Fonts.regular, fontSize: FontSize.caption, lineHeight: 16 },
};

export type Props = TextProps & { variant?: TextVariant; tone?: ColorName };

/** Text in the app's type scale. It follows the phone's text-size setting, up to 1.6 times, so layouts do not break. */
export function Text({ variant = "body", tone = "text", style, ...rest }: Props) {
  const colors = useTheme();
  const { scale } = useTextScale();
  const base = VARIANTS[variant];
  const sized = scale === 1 ? base : { ...base, fontSize: base.fontSize * scale, lineHeight: base.lineHeight * scale };
  return <RNText maxFontSizeMultiplier={1.6} {...rest} style={[sized, { color: colors[tone] }, style]} />;
}
