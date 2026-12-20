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
        // One rose accent on soft blush neutrals (the cycle-tracking look, site-wide). The same values are CSS variables in app/globals.css.
        brand: {
          blue: "#C42F7A", // the accent: links, active states, primary buttons
          "blue-dark": "#A12566",
          "blue-soft": "#FFE4EC",
          "blue-end": "#E04B8F",
          teal: "#C42F7A", // kept as an alias of the accent (one accent only)
          "teal-deep": "#C42F7A",
          lavender: "#8B74E8",
          navy: "#A12566", // the darker accent: banners and the sign-in side panel
          "navy-soft": "#C42F7A",
        },
        ink: {
          DEFAULT: "#3B1F3A",
          muted: "#7D5F79",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          soft: "#FFF0F5", // neutral chip / muted fill
          page: "#FFF7FA",
          glass: "#FFFFFF",
          "glass-strong": "#FFFFFF",
        },
        line: {
          DEFAULT: "#F3DDE6",
          strong: "#E8C9D6",
          divider: "#F8E8EF",
        },
        calm: {
          background: "#FFF7FA",
          text: "#3B1F3A",
          muted: "#7D5F79",
          lavender: "#8B74E8",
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
        card: "24px",
        control: "16px",
      },
      boxShadow: {
        calm: "0 1px 2px rgba(120, 40, 90, 0.05), 0 14px 34px -20px rgba(120, 40, 90, 0.3)",
        card: "0 1px 2px rgba(120, 40, 90, 0.05), 0 14px 34px -20px rgba(120, 40, 90, 0.3)",
        "card-hover": "0 1px 2px rgba(120, 40, 90, 0.07), 0 18px 38px -18px rgba(120, 40, 90, 0.38)",
        glow: "0 1px 2px rgba(161, 37, 102, 0.2)",
        focus: "0 0 0 3px rgba(196, 47, 122, 0.28)",
      },
    },
  },
  plugins: [],
}
