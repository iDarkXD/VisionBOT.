import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          950: "#090b10",
          900: "#111521",
          800: "#181e2f",
          700: "#242c42",
        },
        brand: {
          500: "#5865f2",
          400: "#7289da",
        },
      },
    },
  },
  plugins: [],
};

export default config;
