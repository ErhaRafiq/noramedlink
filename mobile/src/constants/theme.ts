/**
 * Design tokens. The same blush neutrals and the single rose accent as the website
 * (tailwind.config.js, app/globals.css), so the app and the website look like one product.
 */

export const Colors = {
  light: {
    background: "#FFF7FA", // blush page, as the website
    surface: "#FFFFFF",
    surfaceSoft: "#FFF0F5",
    border: "#F3DDE6",
    borderStrong: "#947790", // the edge of a field or control: at least 3:1 against its background
    text: "#3B1F3A",
    textMuted: "#7D5F79",
    primary: "#C42F7A", // the one rose accent
    onPrimary: "#FFFFFF",
    success: "#16794F",
    warning: "#8A4B00",
    danger: "#B42318",
  },
  dark: {
    background: "#1E1222", // the plum dark mode of the cycle pages
    surface: "#2A1830",
    surfaceSoft: "#3A2140",
    border: "#5A3A60",
    borderStrong: "#9A7AA1",
    text: "#F8E9F3",
    textMuted: "#C9A9C4",
    primary: "#FF7FA8",
    onPrimary: "#2A0F1E",
    success: "#6FD6B8",
    warning: "#FFC27A",
    danger: "#FF9A8F",
  },
} as const;

export type ColorName = keyof typeof Colors.light;
export type Palette = { [K in ColorName]: string };

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { control: 8, card: 12, pill: 999 } as const;

/** Nunito for text and Poppins for headings, as the website's default. Loaded in the root layout (src/app/_layout.tsx). */
export const Fonts = {
  regular: "Nunito_400Regular",
  medium: "Nunito_600SemiBold",
  semibold: "Nunito_700Bold",
  heading: "Poppins_600SemiBold",
} as const;

export const FontSize = { caption: 12, small: 14, body: 16, title: 20, heading: 28 } as const;

/** The visit-streak screens (appointments): one accent per side, on light cards. Plus Jakarta Sans is loaded in the root layout. */
export const Streaks = {
  patient: { accent: "#4F46E5", accent2: "#7C3AED", dark: "#3730A3", tint: "#EEF0FF", border: "#ECEEF5" },
  doctor: { accent: "#D6246E", accent2: "#F0559B", dark: "#9D1450", tint: "#FFF0F6", border: "#F3E6EC" },
  flame: "#F97316",
  flameTint: "#FFF4E8",
  success: "#16A34A",
  gold: "#EAB308",
  ink: "#141530",
  muted: "#5F6380",
} as const;
export type StreakSide = "patient" | "doctor";

export const StreakFonts = {
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extra: "PlusJakartaSans_800ExtraBold",
} as const;
