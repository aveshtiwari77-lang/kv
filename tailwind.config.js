/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx}", "./components/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17181A",
        inksoft: "#5B5C60",
        inkfaint: "#93949A",
        gold: "#C9A227",
        golddeep: "#A3801C",
        goldtint: "#FBF3DD",
        negative: "#8B2E2E",
        negativetint: "#F3E3E1",
        line: "#E7E3D6",
      },
      fontFamily: {
        display: ["'Playfair Display'", "serif"],
        mono: ["'IBM Plex Mono'", "monospace"],
      },
    },
  },
  plugins: [],
};
