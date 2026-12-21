/**
 * Design tokens (docs/DESIGN_SYSTEM.md). One accent colour (brand), neutral slate surfaces and four
 * status colours. Use the semantic names below rather than raw Tailwind colours in new code.
 * @type {import('tailwindcss').Config}
 */
module.exports = {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // The university's brown. brand-700 on white is 6.2:1 (WCAG AA for all text sizes).
        brand: {
          50: '#faf6ee',
          100: '#f2e8d3',
          200: '#e4d0a8',
          300: '#d2b273',
          400: '#bf934a',
          500: '#a67a33',
          600: '#8c6526',
          700: '#7a5c1c',
          800: '#5a4010',
          900: '#3d2b0a',
        },
        // Kept so existing class names keep working; maps onto the brand scale.
        primary: { DEFAULT: '#7a5c1c', light: '#a67a33', dark: '#5a4010' },
        canvas: '#f6f5f2', // page background behind cards
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', '"Segoe UI"', 'Roboto', '"Noto Sans"', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgb(15 23 42 / 0.06)',
        overlay: '0 10px 30px -5px rgb(15 23 42 / 0.25)',
      },
      zIndex: { header: '700', drawer: '900', dialog: '1000', toast: '1100' },
    },
  },
  plugins: [],
};
