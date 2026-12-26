/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        midnight: "#080d46",
        deep: "#11165b",
        royal: "#2629b8",
        electric: "#3941df",
        lilac: "#777cff",
        paper: "#f6f7fc",
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Arabic"', '"Segoe UI"', "Tahoma", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
