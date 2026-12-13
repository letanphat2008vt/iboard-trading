/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        iboard: {
          bg: '#0b0e14',
          surface: '#111622',
          panel: '#151b28',
          header: '#1a2233',
          rowAlt: '#131926',
          rowHover: '#1d273b',
          border: '#232e42',
          text: '#e2e8f0',
          muted: '#8896ab',
        },
        vn: {
          ceil: '#d946ef',
          floor: '#06b6d4',
          ref: '#facc15',
          up: '#22c55e',
          down: '#ef4444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'Roboto Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        xxs: ['10px', '14px'],
        xs: ['11px', '15px'],
        sm: ['12px', '17px'],
      },
    },
  },
  plugins: [],
};
