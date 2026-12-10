import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        tactical: {
          bg: "#11140F",
          surface: "#2E3B27",
          olive: "#222C1D",
          border: "#4A5D41",
          sand: "#C8A962",
          sandLight: "#DEC584",
          sandDark: "#9E8242",
          text: "#E8ECE6",
          muted: "#A3B19C",
          radar: "#4ADE80",
          amber: "#F59E0B",
          danger: "#EF4444",
        },
      },
      fontFamily: {
        tactical: ["var(--font-chakra-petch)", "sans-serif"],
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "monospace"],
      },
      boxShadow: {
        tactical: "0 8px 28px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(200, 169, 98, 0.08)",
        sandGlow: "0 0 22px rgba(200, 169, 98, 0.25)",
        radarGlow: "0 0 16px rgba(74, 222, 128, 0.25)",
      },
    },
  },
  plugins: [],
};

export default config;
