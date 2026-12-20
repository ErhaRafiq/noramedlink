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
    primaryEnd: "#E04B8F", // the lighter top of the button gradient (--accent-end)
    primaryDark: "#A12566", // the button edge (--accent-dark)
    primarySoft: "#FFE4EC", // chips and selected fills (--accent-soft)
    borderButton: "#F0C6D6", // the edge of an outline button (--border-button)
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
    primaryEnd: "#FF9BBB",
    primaryDark: "#C9608A",
    primarySoft: "#3A2140",
    borderButton: "#5A3A60",
    onPrimary: "#2A0F1E",
    success: "#6FD6B8",
    warning: "#FFC27A",
    danger: "#FF9A8F",
  },
} as const;

export type ColorName = keyof typeof Colors.light;
export type Palette = { [K in ColorName]: string };

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
/** As tailwind.config.js: rounded-control 16, rounded-card 24. */
export const Radius = { control: 16, card: 24, pill: 999 } as const;

/** The website's card shadow (--shadow-card), as a phone shadow. */
export const CardShadow = {
  shadowColor: "#783A5A",
  shadowOpacity: 0.12,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;

/** Nunito for text and Poppins for headings, as the website's default. Loaded in the root layout (src/app/_layout.tsx). */
export const Fonts = {
  regular: "Nunito_400Regular",
  medium: "Nunito_600SemiBold",
  semibold: "Nunito_700Bold",
  heading: "Poppins_600SemiBold",
} as const;

export const FontSize = { caption: 12, small: 14, body: 16, title: 20, heading: 28 } as const;

/** The visit-streak screens (appointments): the site rose accent on both sides, on light cards. */
export const Streaks = {
  patient: { accent: "#C42F7A", accent2: "#E04B8F", dark: "#A12566", tint: "#FFE4EC", border: "#F3DDE6" },
  doctor: { accent: "#C42F7A", accent2: "#E04B8F", dark: "#A12566", tint: "#FFF0F5", border: "#F3DDE6" },
  flame: "#F97316",
  flameTint: "#FFF4E8",
  success: "#16A34A",
  gold: "#EAB308",
  ink: "#3B1F3A",
  muted: "#7D5F79",
} as const;
export type StreakSide = "patient" | "doctor";

export const StreakFonts = {
  medium: "Nunito_600SemiBold",
  semibold: "Nunito_700Bold",
  bold: "Nunito_700Bold",
  extra: "Poppins_600SemiBold",
} as const;
