/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./pages/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
    "./hooks/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // One indigo accent on calm green-grey neutrals. The same values are CSS variables in app/globals.css.
        brand: {
          blue: "#4F46E5", // the accent: links, active states, primary buttons
          "blue-dark": "#3730A3",
          "blue-soft": "#EEF0FF",
          "blue-end": "#6366F1",
          teal: "#4F46E5", // kept as an alias of the accent (one accent only)
          "teal-deep": "#4F46E5",
          lavender: "#4F46E5",
          navy: "#3730A3", // the darker accent: banners and the sign-in side panel
          "navy-soft": "#4F46E5",
        },
        ink: {
          DEFAULT: "#0F1F1E",
          muted: "#5B6B6A",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          soft: "#F0F4F3", // neutral chip / muted fill
          page: "#F5F8F7",
          glass: "#FFFFFF",
          "glass-strong": "#FFFFFF",
        },
        line: {
          DEFAULT: "#E5ECEB",
          strong: "#D5DFDE",
          divider: "#EEF3F2",
        },
        calm: {
          background: "#F5F8F7",
          text: "#0F1F1E",
          muted: "#5B6B6A",
          lavender: "#4F46E5",
          success: "#1F9D6B",
          warning: "#E0862F",
          error: "#D14343",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: {
        card: "16px",
        control: "12px",
      },
      boxShadow: {
        calm: "0 1px 2px rgba(15, 40, 38, 0.04), 0 12px 32px -18px rgba(15, 40, 38, 0.18)",
        card: "0 1px 2px rgba(15, 40, 38, 0.04), 0 12px 32px -18px rgba(15, 40, 38, 0.18)",
        "card-hover": "0 1px 2px rgba(15, 40, 38, 0.06), 0 16px 36px -18px rgba(15, 40, 38, 0.24)",
        glow: "0 1px 2px rgba(55, 48, 163, 0.2)",
        focus: "0 0 0 3px rgba(79, 70, 229, 0.25)",
      },
    },
  },
  plugins: [],
}
