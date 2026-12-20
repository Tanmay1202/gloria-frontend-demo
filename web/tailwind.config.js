export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Playfair Display', 'Georgia', 'serif'],
      },
      colors: {
        cocoa: {
          950: '#120C09',
          900: '#1C130E',
          800: '#251913',
          700: '#36261E',
          600: '#4A352A',
        },
        amberbavaria: {
          400: '#E8A83E',
          500: '#DB9423',
          600: '#BF7B14',
        },
        cream: '#F6EFE6',
        almond: '#C5B5A5',
        crimson: '#D93636',
        surface: '#FFFFFF',
        ink: '#17201C',
        muted: '#5D6661',
        gloria: {
          50: '#FFF4EB',
          100: '#FFE3CC',
          500: '#F58220',
          600: '#DF6E0E',
          700: '#B85607',
        },
        pine: {
          50: '#ECF8EE',
          100: '#D4F0D9',
          500: '#57C15D',
          600: '#1D6347',
          700: '#154D37',
        },
      },
    },
  },
  plugins: [],
};
