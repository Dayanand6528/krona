/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        sand: {
          DEFAULT: '#F0E3B7',
          light: '#FAF6E9',
          soft: '#F5EED6',
          deep: '#E2CF91',
        },
        sage: {
          DEFAULT: '#97BAB3',
          light: '#C5DBD6',
          soft: '#E3EFEC',
          deep: '#6E9A91',
        },
        cerulean: {
          DEFAULT: '#6D9DB1',
          light: '#A9C8D4',
          soft: '#E1EEF3',
          deep: '#4B7B8F',
        },
        amethyst: {
          DEFAULT: '#716893',
          light: '#A59EC0',
          soft: '#EAE8F2',
          deep: '#534A72',
        },
        plum: {
          DEFAULT: '#371E3B',
          deep: '#241127',
          mid: '#4C2D51',
          ink: '#2A172D',
        },
        shard: {
          cobalt: '#0D5AC4',
          amber: '#E5941C',
          crimson: '#C62828',
        },
      },
      boxShadow: {
        soft: '0 4px 20px -4px rgba(55, 30, 59, 0.08), 0 1px 4px -1px rgba(55, 30, 59, 0.04)',
        card: '0 10px 32px -8px rgba(55, 30, 59, 0.12), 0 2px 10px -2px rgba(55, 30, 59, 0.05)',
        lift: '0 16px 38px -10px rgba(55, 30, 59, 0.18), 0 4px 12px -2px rgba(55, 30, 59, 0.08)',
        btn: '0 6px 16px -4px rgba(55, 30, 59, 0.24)',
        // Backward-safe soft equivalents for any lingering utility references
        hard: '0 10px 28px -8px rgba(55, 30, 59, 0.14)',
        'hard-sm': '0 4px 14px -4px rgba(55, 30, 59, 0.12)',
        'hard-lg': '0 18px 44px -12px rgba(55, 30, 59, 0.20)',
        'hard-sand': '0 10px 28px -8px rgba(240, 227, 183, 0.45)',
        'hard-sage': '0 10px 28px -8px rgba(151, 186, 179, 0.45)',
        'hard-cerulean': '0 12px 30px -8px rgba(109, 157, 177, 0.38)',
      },
    },
  },
  plugins: [],
};
