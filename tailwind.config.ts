import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 950: '#050914', 900: '#0a1020', 800: '#101a33', 700: '#17254a', 600: '#22336a' },
        brand: { 400: '#ffb347', 500: '#ff9a1f', 600: '#f27f0c', 700: '#c9620a' },
        gold: '#e8b84a',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'serif'],
      },
      keyframes: {
        flash: { '0%,100%': { boxShadow: '0 0 0 0 rgba(255,154,31,0)' }, '50%': { boxShadow: '0 0 0 8px rgba(255,154,31,0.55)' } },
        fadeUp: { from: { opacity: '0', transform: 'translateY(12px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { flash: 'flash 1s ease-in-out infinite', fadeUp: 'fadeUp .5s ease both' },
    },
  },
  plugins: [],
};
export default config;
