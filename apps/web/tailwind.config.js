/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Sora"', "ui-sans-serif", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        surface: {
          DEFAULT: "rgb(var(--surface) / <alpha-value>)",
          raised: "rgb(var(--surface-raised) / <alpha-value>)",
          overlay: "rgb(var(--surface-overlay) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "rgb(var(--ink) / <alpha-value>)",
          muted: "rgb(var(--ink-muted) / <alpha-value>)",
          subtle: "rgb(var(--ink-subtle) / <alpha-value>)",
        },
        line: "rgb(var(--line) / <alpha-value>)",
        brand: {
          DEFAULT: "rgb(var(--brand) / <alpha-value>)",
          soft: "rgb(var(--brand-soft) / <alpha-value>)",
          foreground: "rgb(var(--brand-foreground) / <alpha-value>)",
        },
        success: "rgb(var(--success) / <alpha-value>)",
        warning: "rgb(var(--warning) / <alpha-value>)",
        danger: "rgb(var(--danger) / <alpha-value>)",
      },
      boxShadow: {
        panel: "0 1px 0 rgb(var(--line) / 0.6), 0 12px 32px rgb(15 23 42 / 0.08)",
        "panel-dark": "0 1px 0 rgb(var(--line) / 0.5), 0 16px 40px rgb(0 0 0 / 0.35)",
      },
      backgroundImage: {
        "grid-fade":
          "linear-gradient(to right, rgb(var(--line) / 0.35) 1px, transparent 1px), linear-gradient(to bottom, rgb(var(--line) / 0.35) 1px, transparent 1px)",
        "hero-glow":
          "radial-gradient(ellipse 80% 50% at 20% -10%, rgb(var(--brand) / 0.18), transparent 55%), radial-gradient(ellipse 60% 40% at 100% 0%, rgb(14 165 233 / 0.12), transparent 50%)",
      },
      backgroundSize: {
        grid: "28px 28px",
      },
    },
  },
  plugins: [],
};
