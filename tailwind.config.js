/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: 'var(--color-brand)',
        peach: 'var(--color-peach)',
        pink: 'var(--color-pink)',
        lavender: 'var(--color-lavender)',
        sky: 'var(--color-sky)',
        mint: 'var(--color-mint)',
        butter: 'var(--color-butter)',
      },
      borderRadius: {
        card: 'var(--radius-card)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
      },
    },
  },
  plugins: [],
};
