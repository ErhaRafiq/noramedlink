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
        // Brand tokens: the same values as the CSS variables in app/globals.css.
        brand: {
          blue: "#2563EB",
          teal: "#00BFA6",
          navy: "#0F1115",
          "navy-soft": "#171A20",
        },
        ink: {
          DEFAULT: "#111827",
          muted: "#5B6475",
        },
        surface: {
          DEFAULT: "#FFFFFF",
          soft: "#F4F6F9",
          page: "#F5F7FA",
        },
        line: {
          DEFAULT: "#E4E8EE",
          strong: "#CDD3DD",
        },
        calm: {
          background: "#F8FAFC",
          text: "#111827",
          muted: "#6B7280",
          lavender: "#A78BFA",
          success: "#22C55E",
          warning: "#F59E0B",
          error: "#EF4444",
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
        card: "14px",
        control: "10px",
      },
      boxShadow: {
        calm: "0 8px 24px rgba(15, 23, 42, 0.06)",
        card: "0 1px 2px rgba(15, 23, 42, 0.05)",
        "card-hover": "0 1px 2px rgba(15, 23, 42, 0.05), 0 8px 24px rgba(15, 23, 42, 0.06)",
        focus: "0 0 0 3px rgba(37, 99, 235, 0.16)",
      },
    },
  },
  plugins: [],
}
