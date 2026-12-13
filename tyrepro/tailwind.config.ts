import type { Config } from "tailwindcss";
import colors from "tailwindcss/colors";


const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
type Palette = "red" | "amber" | "emerald" | "green" | "blue";
const tint = (p: Palette) => ({
  ...colors[p],
  50: v(`${p}-50`), 100: v(`${p}-100`), 200: v(`${p}-200`),
  700: v(`${p}-700`), 800: v(`${p}-800`), 900: v(`${p}-900`),
});

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#EEF2FF",
          100: "#E0E7FF",
          200: "#C7D2FE",
          300: "#A5B4FC",
          400: "#818CF8",
          500: "#6366F1",
          600: "#4338CA",
          700: "#3730A3",
          800: "#312E81",
          900: "#1E1B4B",
        },

        gray: {                            // NEW from here
          ...colors.gray,
          50: v("gray-50"), 100: v("gray-100"), 200: v("gray-200"), 300: v("gray-300"),
          400: v("gray-400"), 500: v("gray-500"), 600: v("gray-600"), 700: v("gray-700"),
          800: v("gray-800"), 900: v("gray-900"),
        },
        red: tint("red"),
        amber: tint("amber"),
        emerald: tint("emerald"),
        green: tint("green"),
        blue: tint("blue"),
        page: v("page"),
        surface: v("surface"),
        accent: { 500: "#0EA5E9" },
        success: { 50: "#ECFDF5", 500: "#10B981", 700: "#065F46" },
        warning: { 50: "#FFFBEB", 500: "#F59E0B", 700: "#92400E" },
        danger: { 50: "#FEF2F2", 500: "#EF4444", 700: "#991B1B" },
      },
      borderRadius: { xl: "0.75rem", "2xl": "1rem", "3xl": "1.5rem" },
    },
  },
  plugins: [],
};

export default config;