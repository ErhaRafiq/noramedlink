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
        // Midnight Navy / Slate Blue / Muted Ice Blue palette. The same values are CSS variables in app/globals.css.
        brand: {
          blue: "#83BCEB", // muted ice blue: the accent for links, active states, primary buttons
          teal: "#55C6B0", // muted teal: success
          "teal-deep": "#83BCEB",
          lavender: "#A9A5D6", // dusty lavender: secondary highlight
          navy: "#101D38", // midnight navy: main structure
          "navy-soft": "#263B60", // slate blue: surfaces
        },
        ink: {
          DEFAULT: "#F2F5FA", // soft white
          muted: "#B4C0D6", // AA on the navy backgrounds
        },
        surface: {
          DEFAULT: "#263B60",
          soft: "rgba(131, 188, 235, 0.08)",
          page: "transparent", // the background on <body> shows through
          glass: "rgba(38, 59, 96, 0.55)",
          "glass-strong": "rgba(38, 59, 96, 0.72)",
        },
        line: {
          DEFAULT: "rgba(168, 200, 235, 0.16)",
          strong: "rgba(131, 188, 235, 0.4)",
        },
        calm: {
          background: "#111B30",
          text: "#F2F5FA",
          muted: "#B4C0D6",
          lavender: "#A9A5D6",
          success: "#55C6B0",
          warning: "#E9B44C",
          error: "#F08080",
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
        card: "20px",
        control: "12px",
      },
      boxShadow: {
        calm: "0 8px 28px rgba(4, 10, 24, 0.35)",
        card: "0 8px 28px rgba(4, 10, 24, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
        "card-hover": "0 12px 34px rgba(4, 10, 24, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.1)",
        glow: "0 4px 16px rgba(131, 188, 235, 0.25)",
        focus: "0 0 0 3px rgba(131, 188, 235, 0.4)",
      },
    },
  },
  plugins: [],
}
