export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Lilita One', 'Trebuchet MS', 'sans-serif'],
      },
      colors: {
        // Menu red
        brand: {
          50: '#FFF1EE',
          100: '#FFDDD8',
          500: '#D81F26',
          600: '#C2181F',
          700: '#98221F',
        },
        honey: {
          50: '#FFF8E6',
          100: '#FFEBB8',
          300: '#FFD466',
          500: '#F6B62D',
        },
        bavaria: {
          50: '#EEF6FD',
          100: '#D5E8F9',
          500: '#2F86CF',
        },
        cream: { 50: '#FFFBF3' },
        bark: { 500: '#6B5140', 900: '#2E1A10' },
        line: '#EFDFC6',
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
