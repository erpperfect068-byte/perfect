import type { Config } from 'tailwindcss'

/**
 * ألوان Perfect — نسخة مطابقة لـ tokens.css / @theme
 * تُستخدم كمرجع؛ Tailwind v4 يعتمد أساسًا على @theme في main.css
 */
export default {
  content: [
    './app/**/*.{vue,js,ts}',
    './components/**/*.{vue,js,ts}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#F4F9E8',
          100: '#E6F3CE',
          200: '#CFE8A6',
          300: '#B5D97E',
          400: '#9CCB5F',
          500: '#8DC63F',
          600: '#76AB2F',
          700: '#5E8A26',
          800: '#4A6E20',
          900: '#304020',
          950: '#202020',
        },
        'dark-green': '#304020',
        'near-black': '#202020',
        olive: '#608030',
        'app-bg': '#F7F8F5',
        surface: '#FFFFFF',
        border: '#E2E6DC',
        muted: '#6B7360',
        danger: {
          DEFAULT: '#DC2626',
          bg: '#FEF2F2',
        },
        warning: {
          DEFAULT: '#D97706',
          bg: '#FFFBEB',
        },
        amber: {
          DEFAULT: '#F59E0B',
          bg: '#FFFBEB',
        },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Arabic"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'Cascadia Code', 'Segoe UI Mono', 'Menlo', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config
