import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172A24",
        muted: "#78847D",
        line: "#E8ECE8",
        canvas: "#F7F9F7",
        forest: "#176B52",
        mint: "#E5F4EC",
        amber: "#F4A340",
      },
      boxShadow: {
        card: "0 2px 12px rgba(22, 43, 32, 0.045)",
      },
      fontFamily: {
        sans: ["Arial", "Helvetica", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
