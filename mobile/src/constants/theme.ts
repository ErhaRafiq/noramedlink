/**
 * Design tokens. The same graphite-tinted neutrals and the single blue accent as the website
 * (tailwind.config.js, app/globals.css), so the app and the website look like one product.
 */

export const Colors = {
  light: {
    background: "#F5F7FA",
    surface: "#FFFFFF",
    surfaceSoft: "#F4F6F9",
    border: "#E4E8EE",
    borderStrong: "#858EA0", // the edge of a field or control: at least 3:1 against its background
    text: "#111827",
    textMuted: "#5B6475",
    primary: "#2563EB",
    onPrimary: "#FFFFFF",
    success: "#15803D",
    warning: "#B45309",
    danger: "#B91C1C",
  },
  dark: {
    background: "#0F1115",
    surface: "#171A20",
    surfaceSoft: "#1D2129",
    border: "#2A2F39",
    borderStrong: "#6B7385",
    text: "#E8EAEE",
    textMuted: "#A0A7B4",
    primary: "#5B9DF9", // lighter than the light theme's blue, so it reads as text on dark
    onPrimary: "#0B1220", // dark text on the lighter blue: white on it is only 2.7:1
    success: "#4ADE80",
    warning: "#FBBF24",
    danger: "#F87171",
  },
} as const;

export type ColorName = keyof typeof Colors.light;
export type Palette = { [K in ColorName]: string };

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { control: 8, card: 12, pill: 999 } as const;

/** Inter, loaded in the root layout (src/app/_layout.tsx). */
export const Fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
} as const;

export const FontSize = { caption: 12, small: 14, body: 16, title: 20, heading: 28 } as const;
