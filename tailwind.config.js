/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './main.jsx', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: { sans: ['Tajawal', 'system-ui', 'sans-serif'] },
      colors: {
        indigo: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b', 950: '#022c22' },
      },
      boxShadow: { md: '0 2px 10px rgba(15,60,45,.08)', lg: '0 6px 20px rgba(15,60,45,.10)' },
    },
  },
  plugins: [],
}
