/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        midnight: "#080d2d",
        royal: "#171c91",
        electric: "#3029dc",
        paper: "#f5f6fb",
      },
      fontFamily: {
        sans: ['"Noto Sans Arabic"', '"Segoe UI"', "Tahoma", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
